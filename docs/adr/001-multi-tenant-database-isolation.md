
# Multi-Tenant Database Isolation Architecture

## 1. Introduction

This document describes two MongoDB multi-tenant database isolation strategies for the Distributed Workflow and Saga Orchestration Engine.

The two strategies are:

1. Shared Database with Tenant Discriminator Key.
2. Separate Database per Tenant with Dynamic Connection Pools.

## 2. Strategy A: Discriminator Key

In this approach, multiple tenants share the same MongoDB database and collection.

Each document contains a tenantId field to identify its owner.

Example:

{
  "tenantId": "company_A",
  "workflowName": "Order Processing",
  "status": "active"
}

{
  "tenantId": "company_B",
  "workflowName": "Invoice Processing",
  "status": "active"
}

### Advantages
- Lower infrastructure cost.
- Easier database management.
- Efficient resource utilization.
- Suitable for many small tenants.

### Disadvantages
- Every query must enforce tenantId filtering.
- Incorrect queries may expose another tenant's data.
- Less physical isolation between tenants.

## 3. Strategy B: Separate Database per Tenant

In this approach, each tenant has its own MongoDB database.

Examples:

- tenant_company_a
- tenant_company_b

The application dynamically selects the correct database based on the authenticated tenant context.

### Advantages
- Stronger data isolation.
- Easier tenant-specific backup and restore.
- Independent database-level configuration.
- Suitable for tenants requiring stronger isolation.

### Disadvantages
- Higher operational complexity.
- More database connections to manage.
- Increased resource usage.
- Requires connection pooling and lifecycle management.

## 4. Dynamic Connection Pool Strategy

The application maintains reusable MongoDB connections for tenant databases.

A tenant-to-database mapping identifies the database assigned to each tenant.

The application should:

- Authenticate the tenant.
- Resolve the tenant's database.
- Reuse an existing connection when available.
- Create a connection when required.
- Limit the number of cached connections.
- Close idle connections safely.

## 5. Security Considerations

- Never trust a tenantId supplied directly by an unauthenticated client.
- Derive tenant identity from authenticated context.
- Enforce tenant isolation in every database operation.
- Use least-privilege database credentials.
- Keep database credentials in environment variables.
- Never expose credentials in source code or GitHub.

## 6. Initial Recommendation

Use the discriminator-key strategy for tenants with standard isolation requirements.

Use separate databases with dynamic connection pooling for tenants requiring stronger isolation or independent database administration.

A hybrid architecture can support both strategies based on tenant requirements.


## 7. Dynamic Multi-Database Connection Pool Architecture

### 7.1 Overview

In this strategy, each tenant is assigned a separate MongoDB database.

The application dynamically selects the correct database using the authenticated tenant identity.

Example:

- company_A → tenant_company_a
- company_B → tenant_company_b

### 7.2 Connection Management

The application uses MongoDB Node.js Driver to manage database connections.

A shared MongoClient is maintained for tenants using the same MongoDB Atlas cluster.

The application selects the tenant-specific database using the database name.

### 7.3 Connection Pooling

Connection pooling allows the application to reuse existing database connections instead of creating a new connection for every request.

Benefits:

- Reduces connection overhead.
- Improves application performance.
- Prevents unnecessary connection creation.
- Supports multiple tenants efficiently.

### 7.4 Tenant Database Selection

The application follows these steps:

1. Authenticate the incoming request.
2. Identify the tenant from the authenticated context.
3. Resolve the tenant's assigned database name.
4. Select the database using the shared MongoClient.
5. Execute database operations only within that tenant's database.

### 7.5 Security and Isolation

- Tenant identity must come from authenticated context.
- Database names must be resolved through a trusted tenant registry.
- Clients must not directly choose arbitrary database names.
- Database credentials must be stored securely.
- Connection pools must have appropriate resource limits.

### 7.6 Resource Management

- Reuse existing MongoClient connections.
- Avoid creating a new MongoClient for every request.
- Configure maximum pool size.
- Monitor connection usage.
- Close the MongoClient gracefully during application shutdown.


## 8. Comparative Analysis

| Criteria | Discriminator Key | Dynamic Multi-Database |
|---|---|---|
| Database Structure | Shared Database | Separate Database per Tenant |
| Data Isolation | Logical Isolation | Database-Level Isolation |
| Infrastructure Cost | Lower | Higher |
| Query Complexity | Requires tenantId filtering | Tenant-specific database selection |
| Connection Management | Simpler | Requires connection management |
| Scalability | Suitable for many small tenants | Suitable for tenants needing stronger isolation |
| Backup and Restore | More complex per tenant | Easier per tenant |
| Security Risk | Incorrect tenant filtering may expose data | Incorrect database mapping may expose data |

## 9. Advantages and Disadvantages

### Discriminator Key

Advantages:
- Lower operational cost.
- Simple database management.
- Efficient resource utilization.

Disadvantages:
- Every query must enforce tenant isolation.
- Requires careful query validation.
- Individual tenant backup can be more complex.

### Dynamic Multi-Database

Advantages:
- Stronger database-level separation.
- Independent tenant backup and restore.
- Supports tenant-specific database configuration.

Disadvantages:
- Higher operational complexity.
- Requires connection pool management.
- Uses more database resources.

## 10. Architectural Recommendation

The discriminator-key strategy is suitable for standard tenants that share common infrastructure and have similar security requirements.

The dynamic multi-database strategy is suitable for tenants requiring stronger database-level isolation, independent backup and restore, or tenant-specific database administration.

A hybrid architecture can support both strategies based on tenant requirements.
