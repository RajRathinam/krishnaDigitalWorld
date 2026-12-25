import axios from 'axios';
import { baseUrl } from '@/config/baseUrl';

// TECH-006: requests no longer wait forever. 60 s for normal calls (the biggest list/export pages need a while); file uploads
// (FormData: product images, ad videos up to 100 MB) have no overall timeout because their duration depends on the connection.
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
    if (typeof FormData !== 'undefined' && config.data instanceof FormData && config.timeout === API_TIMEOUT_MS) {
        config.timeout = 0;
    }
    return config;
});

// TECH-006: an expired or revoked token (401) on any call except the login calls themselves signs the admin out and shows the
// login page, instead of leaving every screen half-broken until a manual logout.
const AUTH_CALLS = /\/auth\/(login|verify-login|resend-otp|register|verify-otp)/;
export const handleUnauthorized = (error, { storage = localStorage, redirect = (to) => window.location.assign(to), pathname = () => window.location.pathname } = {}) => {
    const status = error && error.response && error.response.status;
    const url = String((error && error.config && error.config.url) || '');
    if (status === 401 && !AUTH_CALLS.test(url) && storage.getItem('authToken')) {
        storage.removeItem('authToken');
        storage.removeItem('user');
        if (!String(pathname()).startsWith('/login')) redirect('/login');
        return true;
    }
    return false;
};

api.interceptors.response.use((response) => response, (error) => {
    handleUnauthorized(error);
    return Promise.reject(error);
});

export default api;
