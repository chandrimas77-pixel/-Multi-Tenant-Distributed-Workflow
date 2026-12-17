import axios from 'axios';

const AUTH_KEY = 'dag-canvas-api-key';

export function getStoredApiKey() {
  return localStorage.getItem(AUTH_KEY) || '';
}
export function storeApiKey(key) {
  localStorage.setItem(AUTH_KEY, key);
}
export function clearStoredApiKey() {
  localStorage.removeItem(AUTH_KEY);
}

function client(apiKey) {
  return axios.create({ baseURL: '/api', headers: { 'x-api-key': apiKey } });
}

// Tenant creation needs no API key yet — it's how you get one.
export const createTenant = (name, tier = 'free') =>
  axios.post('/api/tenants', { name, tier }).then((r) => r.data);

export const listWorkflows = (apiKey) =>
  client(apiKey)
    .get('/workflows')
    .then((r) => r.data);

export const getWorkflow = (apiKey, id) =>
  client(apiKey)
    .get(`/workflows/${id}`)
    .then((r) => r.data);

export const createWorkflow = (apiKey, payload) =>
  client(apiKey)
    .post('/workflows', payload)
    .then((r) => r.data);

export const updateWorkflow = (apiKey, id, payload) =>
  client(apiKey)
    .put(`/workflows/${id}`, payload)
    .then((r) => r.data);

export const deleteWorkflow = (apiKey, id) =>
  client(apiKey)
    .delete(`/workflows/${id}`)
    .then((r) => r.data);
