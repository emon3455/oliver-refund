/**
 * SafeUtils - Input sanitization and validation utilities
 * 
 * Ensures all data is properly validated and sanitized before
 * being stored in the database or used in operations.
 */
class SafeUtils {
  /**
   * Sanitizes and validates input data
   * 
   * @param {Object} data - Input data to sanitize
   * @param {Object} options - Validation options
   * @param {Array<string>} [options.requiredFields] - Required field names
   * @param {Array<string>} [options.allowedFields] - Allowed field names
   * @returns {Object} Sanitized and validated data
   * @throws {Error} If validation fails
   */
  static sanitizeValidate(data, options = {}) {
    const { requiredFields = [], allowedFields = [] } = options;

    if (!data || typeof data !== 'object') {
      throw new Error('Invalid input: data must be an object');
    }

    // Check required fields
    for (const field of requiredFields) {
      if (data[field] === undefined || data[field] === null || data[field] === '') {
        throw new Error(`Required field missing: ${field}`);
      }
    }

    // Filter to only allowed fields
    const sanitized = {};
    const fieldsToCheck = allowedFields.length > 0 ? allowedFields : Object.keys(data);

    for (const field of fieldsToCheck) {
      if (data.hasOwnProperty(field) && data[field] !== undefined) {
        sanitized[field] = this.sanitizeValue(data[field], field);
      }
    }

    return sanitized;
  }

  /**
   * Sanitizes a single value based on its type
   * 
   * @param {*} value - Value to sanitize
   * @param {string} fieldName - Field name for context
   * @returns {*} Sanitized value
   */
  static sanitizeValue(value, fieldName) {
    // Handle null/undefined
    if (value === null || value === undefined) {
      return value;
    }

    // Handle strings - trim and prevent XSS
    if (typeof value === 'string') {
      return this.sanitizeString(value);
    }

    // Handle numbers
    if (typeof value === 'number') {
      return this.sanitizeNumber(value);
    }

    // Handle booleans
    if (typeof value === 'boolean') {
      return value;
    }

    // Handle arrays - recursively sanitize each element
    if (Array.isArray(value)) {
      return value.map((item, index) => this.sanitizeValue(item, `${fieldName}[${index}]`));
    }

    // Handle objects - recursively sanitize each property
    if (typeof value === 'object') {
      const sanitized = {};
      for (const [key, val] of Object.entries(value)) {
        sanitized[key] = this.sanitizeValue(val, `${fieldName}.${key}`);
      }
      return sanitized;
    }

    // For other types, return as-is
    return value;
  }

  /**
   * Sanitizes a string value
   * 
   * @param {string} str - String to sanitize
   * @returns {string} Sanitized string
   */
  static sanitizeString(str) {
    if (typeof str !== 'string') {
      return str;
    }

    // Trim whitespace
    let sanitized = str.trim();

    // Remove null bytes
    sanitized = sanitized.replace(/\0/g, '');

    // Basic XSS prevention - remove script tags and event handlers
    sanitized = sanitized.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    sanitized = sanitized.replace(/on\w+\s*=\s*["'][^"']*["']/gi, '');

    return sanitized;
  }

  /**
   * Sanitizes a number value
   * 
   * @param {number} num - Number to sanitize
   * @returns {number} Sanitized number
   */
  static sanitizeNumber(num) {
    if (typeof num !== 'number') {
      return num;
    }

    // Check for NaN
    if (isNaN(num)) {
      throw new Error('Invalid number: NaN');
    }

    // Check for Infinity
    if (!isFinite(num)) {
      throw new Error('Invalid number: Infinity');
    }

    return num;
  }

  /**
   * Validates an email address
   * 
   * @param {string} email - Email to validate
   * @returns {boolean} True if valid
   */
  static isValidEmail(email) {
    if (!email || typeof email !== 'string') {
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  /**
   * Validates a UUID
   * 
   * @param {string} uuid - UUID to validate
   * @returns {boolean} True if valid
   */
  static isValidUUID(uuid) {
    if (!uuid || typeof uuid !== 'string') {
      return false;
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  /**
   * Validates an ISO timestamp
   * 
   * @param {string} timestamp - Timestamp to validate
   * @returns {boolean} True if valid
   */
  static isValidISOTimestamp(timestamp) {
    if (!timestamp || typeof timestamp !== 'string') {
      return false;
    }

    const date = new Date(timestamp);
    return date.toISOString() === timestamp;
  }

  /**
   * Generates a safe unique ID
   * 
   * @param {string} prefix - Optional prefix
   * @returns {string} Unique ID
   */
  static generateId(prefix = '') {
    const timestamp = Date.now().toString(36);
    const randomPart = Math.random().toString(36).substring(2, 15);
    return prefix ? `${prefix}_${timestamp}_${randomPart}` : `${timestamp}_${randomPart}`;
  }

  /**
   * Deep clone an object safely
   * 
   * @param {Object} obj - Object to clone
   * @returns {Object} Cloned object
   */
  static deepClone(obj) {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }

    if (obj instanceof Date) {
      return new Date(obj.getTime());
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.deepClone(item));
    }

    const cloned = {};
    for (const [key, value] of Object.entries(obj)) {
      cloned[key] = this.deepClone(value);
    }

    return cloned;
  }
}

module.exports = SafeUtils;
