import axios from 'axios';
import { baseUrl } from '@/config/baseUrl';

// TECH-006: requests no longer wait forever (60 s; file uploads have no overall timeout)
export const API_TIMEOUT_MS = 60000;

const api = axios.create({
    baseURL: baseUrl,
    timeout: API_TIMEOUT_MS,
    headers: {
        'Content-Type': 'application/json',
    },
});

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('authToken');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    
    // Let browser automatically set Content-Type with boundary for FormData
    if (config.data instanceof FormData) {
        delete config.headers['Content-Type'];
        if (config.timeout === API_TIMEOUT_MS) config.timeout = 0; // uploads: duration depends on the connection
    }
    
    return config;
});

export default api;
