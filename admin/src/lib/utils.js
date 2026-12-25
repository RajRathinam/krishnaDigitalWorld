import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
    return twMerge(clsx(inputs));
}

// True when a className string sets its own padding (p-, px-, pt- ...), with or without a breakpoint prefix.
// UI primitives use it to keep their mobile padding only when the caller did not choose a padding itself,
// so a caller's "p-0" or "pt-6" is never mixed with a responsive default.
export function hasPaddingClass(className) {
    return typeof className === "string" && /(^|\s)([a-z-]+:)*-?p[xytrbl]?-/.test(className);
}

// True when a className string sets its own font size (text-xs ... text-9xl or text-[..px])
export function hasTextSizeClass(className) {
    return typeof className === "string" && /(^|\s)([a-z-]+:)*text-(xs|sm|base|lg|[2-9]?xl|\[\d)/.test(className);
}

export const getImageUrl = (path) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    // Use environment variable or default to localhost:5000
    const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
    return `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
};

// Add getVideoUrl function (similar to getImageUrl)
export const getVideoUrl = (path) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    if (path.startsWith('data:')) return path; // Handle data URLs
    // Use environment variable or default to localhost:5000
    const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
    return `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
};

// Add formatDate function
export const formatDate = (dateString) => {
    if (!dateString) return '';
    
    const date = new Date(dateString);
    
    // Check if date is valid
    if (isNaN(date.getTime())) return '';
    
    // Format: "Jan 15, 2024" or with time: "Jan 15, 2024, 14:30"
    const options = {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    };
    
    return date.toLocaleDateString('en-US', options);
};

// Optional: Simple date format without time
export const formatDateSimple = (dateString) => {
    if (!dateString) return '';
    
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
};

// Optional: Format currency
export const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(amount);
};

// Optional: Truncate text
export const truncateText = (text, maxLength = 50) => {
    if (!text || text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
};