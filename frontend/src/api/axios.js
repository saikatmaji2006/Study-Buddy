import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use((config) => {
  // Token is passed per-request via headers, not globally
  return config;
});

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      const { status, data } = error.response;
      if (status === 401) {
        // Could redirect to login
        console.warn('Unauthorized request');
      }
      return Promise.reject({ status, message: data.error || 'Request failed', data });
    }
    if (error.request) {
      return Promise.reject({ status: 0, message: 'Network error — please check your connection' });
    }
    return Promise.reject({ status: 0, message: error.message });
  }
);

export default api;
