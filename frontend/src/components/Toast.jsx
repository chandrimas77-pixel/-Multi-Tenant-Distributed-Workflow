import React from 'react';

export default function Toast({ toast }) {
  if (!toast) return null;
  return (
    <div className={`toast toast--${toast.type}`}>
      <span className="toast__dot" />
      {toast.message}
    </div>
  );
}
