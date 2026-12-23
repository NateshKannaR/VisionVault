/**
 * vault.js — Local Privacy Vault Manager with AES-256-GCM Encryption
 *
 * Credentials and personal identifiers stored in chrome.storage.local are encrypted at rest
 * using AES-256-GCM with PBKDF2-HMAC-SHA256 key derivation (310,000 iterations by default).
 *
 * Note on threat model: When no user PIN is configured, a random device-local key shares the
 * browser profile with the ciphertext. Setting a PIN protects ciphertext against offline
 * inspection of storage. Real values are resolved locally on-device.
 */

(function (global) {
  const DEFAULT_MISSION_VAULT = {
    satellite_name: "INSAT-4B",
    mission_id: "INSAT-4B / M-201",
    operator: "R. Sharma",
    launch_date: "2007-03-12",
    orbit_type: "Geostationary (GEO)",
    orbital_inclination: "0.05°",
    apogee: "35,786 km",
    perigee: "35,786 km",
    tle_line_1: "1 30798U 07007A 26248.51249811 -.00000124 00000-0 10000-4 0 9991",
    tle_line_2: "2 30798 0.0512 87.2145 0001248 145.2104 214.8901 1.00273412 71234",
    ground_station_freq: "14.250 GHz (Ku-Band)",
    encryption_key_ref: "ISRO-KMS-EK-2026-04871",
    name: "R. Sharma",
    email: "r.sharma@isro.gov.in",
    username: "rsharma_mcc",
    phone: "+91 80 2217 2296",
    company: "ISRO Master Control Facility (MCF)",
    address: "MCF Salgame Road, Hassan, Karnataka, India",
    zip: "573201",
    password: "ISRO-MCF-SECURE-AUTH-2026",
    about: "Senior Mission Operations Controller — INSAT / GSAT Series"
  };

  const VAULT_KEY_MAP = {
    // satellite & telemetry
    satellite_name: "satellite_name",
    satellite: "satellite_name",
    sat_name: "satellite_name",
    "satellite-name": "satellite_name",
    mission_id: "mission_id",
    mission: "mission_id",
    "mission-id": "mission_id",
    operator: "operator",
    operator_name: "operator",
    "operator on duty": "operator",
    "operator-name": "operator",
    duty: "operator",
    launch_date: "launch_date",
    "launch-date": "launch_date",
    orbit_type: "orbit_type",
    "orbit-type": "orbit_type",
    orbit: "orbit_type",
    orbital_inclination: "orbital_inclination",
    inclination: "orbital_inclination",
    "orbital-inclination": "orbital_inclination",
    apogee: "apogee",
    perigee: "perigee",
    tle_line_1: "tle_line_1",
    "tle-line-1": "tle_line_1",
    tle1: "tle_line_1",
    tle_1: "tle_line_1",
    "tle-1": "tle_line_1",
    "tle 1": "tle_line_1",
    tle_line_2: "tle_line_2",
    "tle-line-2": "tle_line_2",
    tle2: "tle_line_2",
    tle_2: "tle_line_2",
    "tle-2": "tle_line_2",
    "tle 2": "tle_line_2",
    ground_station_freq: "ground_station_freq",
    "ground-station-freq": "ground_station_freq",
    "ground station freq": "ground_station_freq",
    frequency: "ground_station_freq",
    freq: "ground_station_freq",
    downlink_freq: "ground_station_freq",
    "downlink-freq": "ground_station_freq",
    "downlink freq": "ground_station_freq",
    downlink: "ground_station_freq",
    downlink_frequency: "ground_station_freq",
    "downlink frequency": "ground_station_freq",
    encryption_key_ref: "encryption_key_ref",
    "encryption-key-ref": "encryption_key_ref",
    encryption_key: "encryption_key_ref",
    key_ref: "encryption_key_ref",
    // contact & personal
    email: "email",
    mail: "email",
    "email-address": "email",
    phone: "phone",
    tel: "phone",
    mobile: "phone",
    name: "name",
    fullname: "name",
    "full-name": "name",
    first_name: "first_name",
    "first-name": "first_name",
    firstname: "first_name",
    last_name: "last_name",
    "last-name": "last_name",
    lastname: "last_name",
    surname: "last_name",
    username: "username",
    user: "username",
    address: "address",
    street: "address",
    "street-address": "address",
    city: "city",
    town: "city",
    state: "state",
    province: "state",
    country: "country",
    nation: "country",
    company: "company",
    org: "company",
    zip: "zip",
    postal: "zip",
    "postal-code": "zip",
    password: "password",
    passwd: "password",
    pass: "password",
    about: "about",
    bio: "about",
    description: "about",
    occupation: "occupation",
    job: "occupation",
    "job-title": "occupation",
    profession: "occupation",
    designation: "occupation",
    work: "occupation",
    annual_income: "annual_income",
    "annual-income": "annual_income",
    income: "annual_income",
    salary: "annual_income",
    "annual-salary": "annual_income",
    ctc: "annual_income",
    earnings: "annual_income",
    marital_status: "marital_status",
    "marital-status": "marital_status",
    marital: "marital_status",
    gender: "gender",
    sex: "gender",
    father_name: "father_name",
    "father-name": "father_name",
    father: "father_name",
    mother_name: "mother_name",
    "mother-name": "mother_name",
    mother: "mother_name",
    qualification: "qualification",
    degree: "qualification",
    education: "qualification",
    nationality: "nationality",
    citizenship: "nationality",
    dob: "dob",
    "date-of-birth": "dob",
    "birth-date": "dob",
    pan: "pan",
    "pan-card": "pan",
    "pan-number": "pan",
    pan_card: "pan",
    pan_number: "pan",
    aadhaar: "aadhaar",
    aadhar: "aadhaar",
    aadhaar_number: "aadhaar",
    "aadhaar-number": "aadhaar",
    aadhar_number: "aadhaar",
    "aadhar-number": "aadhaar",
    account_number: "account_number",
    "account-number": "account_number",
    account_no: "account_number",
    "account-no": "account_number",
    bank_account: "account_number",
    "bank-account": "account_number",
    account: "account_number",
    ifsc: "ifsc",
    ifsc_code: "ifsc",
    "ifsc-code": "ifsc",
    ifsc_number: "ifsc",
    customer_id: "customer_id",
    "customer-id": "customer_id",
    cust_id: "customer_id",
    client_id: "customer_id",
    branch: "branch",
    branch_name: "branch",
    "branch-name": "branch",
    upi: "upi",
    upi_id: "upi",
    "upi-id": "upi",
    vpa: "upi",
    passport: "passport",
    "passport-number": "passport",
    passport_number: "passport",
    emp_id: "empId",
    empid: "empId",
    "emp-id": "empId",
    employee_id: "empId",
    "employee-id": "empId",
    dept: "dept",
    department: "dept"
  };

  // ── Cryptographic Constants & Memory Session State ─────────────────────────
  const AES_CIPHER = "AES-GCM";
  const AES_KEY_LENGTH = 256;
  const PBKDF2_ITERATIONS = 310000;
  const PBKDF2_MIN_ITERATIONS = 100000;
  const PBKDF2_MAX_ITERATIONS = 2000000;
  const PBKDF2_HASH = "SHA-256";
  const DEFAULT_AUTO_LOCK_MINUTES = 5;
  const PIN_HASH_PREFIX = "pbkdf2-sha256$";

  let autoLockMs = DEFAULT_AUTO_LOCK_MINUTES * 60 * 1000;
  let sessionDecryptedVault = null;
  let sessionPin = null;
  let unlockedUntil = 0;
  let lockTimer;

  function cachePin(pin) {
    sessionPin = pin;
    unlockedUntil = Date.now() + autoLockMs;
    clearTimeout(lockTimer);
    lockTimer = setTimeout(lockVault, autoLockMs);
    lockTimer?.unref?.();
  }
  function expireSession() {
    if (sessionPin && Date.now() >= unlockedUntil) lockVault();
  }

  function setAutoLockMinutes(minutes) {
    const n = Number(minutes);
    if (!Number.isFinite(n) || n < 1 || n > 120) {
      throw new Error("Auto-lock timeout must be between 1 and 120 minutes.");
    }
    autoLockMs = Math.round(n) * 60 * 1000;
    if (sessionPin) cachePin(sessionPin);
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ vaultAutoLockMinutes: Math.round(n) }).catch(() => {});
    }
    return Math.round(n);
  }

  function getAutoLockMinutes() {
    return Math.round(autoLockMs / 60000);
  }

  function constantTimeEqual(a, b) {
    const sa = String(a || "");
    const sb = String(b || "");
    if (sa.length !== sb.length || sa.length === 0) return false;
    let diff = 0;
    for (let i = 0; i < sa.length; i++) {
      diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
    }
    return diff === 0;
  }

  function getSecureRandomBytes(length) {
    const bytes = new Uint8Array(length);
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      crypto.getRandomValues(bytes);
      return bytes;
    }
    if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(bytes);
      return bytes;
    }
    if (typeof require !== "undefined") {
      try {
        const nodeCrypto = require("crypto");
        if (typeof nodeCrypto.randomFillSync === "function") {
          nodeCrypto.randomFillSync(bytes);
          return bytes;
        }
      } catch (_) {}
    }
    throw new Error("Cryptographically secure random number generator (CSPRNG) is unavailable.");
  }

  function getSubtleCrypto() {
    if (typeof crypto !== "undefined" && crypto.subtle) return crypto.subtle;
    if (typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.subtle) return globalThis.crypto.subtle;
    try {
      const nodeCrypto = require("crypto");
      return nodeCrypto.webcrypto ? nodeCrypto.webcrypto.subtle : null;
    } catch (_) {
      return null;
    }
  }

  function bufferToHex(buf) {
    const arr = new Uint8Array(buf);
    let hex = "";
    for (let i = 0; i < arr.length; i++) {
      hex += arr[i].toString(16).padStart(2, "0");
    }
    return hex;
  }

  function hexToBuffer(hex) {
    const clean = String(hex || "").trim();
    const bytes = new Uint8Array(Math.ceil(clean.length / 2));
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
    }
    return bytes;
  }

  /**
   * Generates a cryptographically secure random 16-byte hex salt string.
   * Fails securely if no CSPRNG is available (never falls back to Math.random()).
   */
  function generateSalt() {
    return bufferToHex(getSecureRandomBytes(16));
  }

  /**
   * Legacy single-round SHA-256 digest retained ONLY for migrating pre-1.3 stored PIN hashes.
   */
  async function legacySha256Pin(pin, salt) {
    const text = (salt || "") + (pin || "");
    const subtle = getSubtleCrypto();
    if (subtle) {
      const enc = new TextEncoder();
      const hashBuf = await subtle.digest("SHA-256", enc.encode(text));
      return bufferToHex(hashBuf);
    }
    throw new Error("Cryptographic hash function unavailable");
  }

  /**
   * Computes a salted PBKDF2-HMAC-SHA256 verifier for a PIN.
   * Format: "pbkdf2-sha256$<iterations>$<64-hex-chars>"
   */
  async function hashPin(pin, salt, iterations = PBKDF2_ITERATIONS) {
    if (!Number.isSafeInteger(iterations) || iterations < PBKDF2_MIN_ITERATIONS || iterations > PBKDF2_MAX_ITERATIONS) {
      throw new Error("Invalid PBKDF2 iteration count");
    }
    const subtle = getSubtleCrypto();
    if (!subtle) {
      throw new Error("Web Crypto API (subtle) is unavailable");
    }
    const enc = new TextEncoder();
    const keyMaterial = await subtle.importKey(
      "raw",
      enc.encode(String(pin || "")),
      { name: "PBKDF2" },
      false,
      ["deriveBits"]
    );
    const derived = await subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: enc.encode(String(salt || "")),
        iterations,
        hash: PBKDF2_HASH
      },
      keyMaterial,
      256
    );
    return `${PIN_HASH_PREFIX}${iterations}$${bufferToHex(derived)}`;
  }

  /**
   * Derives a 256-bit AES-GCM CryptoKey from a passphrase and salt using PBKDF2.
   */
  async function deriveAesKey(passphrase, saltBytes, iterations = PBKDF2_ITERATIONS) {
    const subtle = getSubtleCrypto();
    if (!subtle) throw new Error("Web Crypto API (subtle) is unavailable");
    if (!Number.isSafeInteger(iterations) || iterations < PBKDF2_MIN_ITERATIONS || iterations > PBKDF2_MAX_ITERATIONS) {
      throw new Error("Unsupported PBKDF2 iteration count in vault envelope");
    }
    const enc = new TextEncoder();
    const keyMaterial = await subtle.importKey(
      "raw",
      enc.encode(passphrase),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );
    return await subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: saltBytes,
        iterations,
        hash: PBKDF2_HASH
      },
      keyMaterial,
      { name: AES_CIPHER, length: AES_KEY_LENGTH },
      false,
      ["encrypt", "decrypt"]
    );
  }

  /**
   * Encrypts a vault object using AES-256-GCM with PBKDF2-HMAC-SHA256 key derivation.
   */
  async function encryptVaultData(vaultObj, passphrase) {
    const subtle = getSubtleCrypto();
    if (!subtle) throw new Error("Web Crypto API (subtle) is unavailable");
    const saltBytes = getSecureRandomBytes(16);
    const ivBytes = getSecureRandomBytes(12);

    const key = await deriveAesKey(passphrase, saltBytes, PBKDF2_ITERATIONS);
    const enc = new TextEncoder();
    const plaintext = JSON.stringify(vaultObj || {});
    const cipherBuf = await subtle.encrypt(
      { name: AES_CIPHER, iv: ivBytes },
      key,
      enc.encode(plaintext)
    );

    return {
      version: 2,
      cipher: "AES-GCM-256",
      kdf: "PBKDF2-SHA256",
      iterations: PBKDF2_ITERATIONS,
      salt: bufferToHex(saltBytes),
      iv: bufferToHex(ivBytes),
      ciphertext: bufferToHex(cipherBuf),
      updatedAt: Date.now()
    };
  }

  /**
   * Decrypts an AES-256-GCM encrypted vault envelope.
   */
  async function decryptVaultData(envelope, passphrase) {
    if (!envelope || !envelope.ciphertext || !envelope.iv || !envelope.salt) {
      throw new Error("Invalid encrypted vault envelope");
    }
    if (envelope.cipher && envelope.cipher !== "AES-GCM-256") {
      throw new Error("Unsupported vault cipher");
    }
    if (envelope.kdf && envelope.kdf !== "PBKDF2-SHA256") {
      throw new Error("Unsupported vault key derivation function");
    }
    const subtle = getSubtleCrypto();
    if (!subtle) throw new Error("Web Crypto API (subtle) is unavailable");

    const iterations = envelope.iterations !== undefined ? Number(envelope.iterations) : 100000;
    const saltBytes = hexToBuffer(envelope.salt);
    const ivBytes = hexToBuffer(envelope.iv);
    const cipherBytes = hexToBuffer(envelope.ciphertext);
    if (saltBytes.length < 16 || ivBytes.length !== 12) {
      throw new Error("Invalid salt or IV length in encrypted vault envelope");
    }

    const key = await deriveAesKey(passphrase, saltBytes, iterations);
    const decryptedBuf = await subtle.decrypt(
      { name: AES_CIPHER, iv: ivBytes },
      key,
      cipherBytes
    );

    const dec = new TextDecoder();
    return JSON.parse(dec.decode(decryptedBuf));
  }

  /**
   * Device-bound master secret for at-rest encryption when no user PIN is set.
   * Fails securely when extension storage is unavailable (no hardcoded key fallback).
   */
  async function getOrCreateDeviceMasterSecret() {
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
      throw new Error("Local extension storage is unavailable for device key management.");
    }
    const data = await chrome.storage.local.get("vaultDeviceKey");
    if (data.vaultDeviceKey && typeof data.vaultDeviceKey === "string" && data.vaultDeviceKey.length >= 64) {
      return data.vaultDeviceKey;
    }
    const newKey = generateSalt() + generateSalt();
    await chrome.storage.local.set({ vaultDeviceKey: newKey });
    return newKey;
  }

  /**
   * Retrieves the local vault object from chrome.storage.local, decrypting with AES-GCM-256.
   */
  async function getVault(optionalPin) {
    expireSession();
    if (sessionDecryptedVault) {
      return { ...sessionDecryptedVault };
    }
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
      return {};
    }

    const data = await chrome.storage.local.get(["vaultEncrypted", "vault", "vaultPinHash", "vaultSalt", "vaultDeviceKey"]);
    const hasPin = Boolean(data.vaultPinHash && data.vaultSalt);

    // 1. If encrypted envelope exists:
    if (data.vaultEncrypted) {
      if (hasPin) {
        const pin = optionalPin || sessionPin;
        if (pin) {
          try {
            const decrypted = await decryptVaultData(data.vaultEncrypted, pin);
            sessionDecryptedVault = decrypted;
            cachePin(pin);
            return { ...(decrypted || {}) };
          } catch (_) {
            return {};
          }
        }
        // Locked: return empty object so locked state does not leak values
        return {};
      } else {
        // Encrypted with device master secret
        try {
          const deviceKey = data.vaultDeviceKey || (await getOrCreateDeviceMasterSecret());
          const decrypted = await decryptVaultData(data.vaultEncrypted, deviceKey);
          sessionDecryptedVault = decrypted;
          return { ...(decrypted || {}) };
        } catch (_) {
          return {};
        }
      }
    }

    // 2. Transparent migration: if legacy plaintext vault exists, encrypt it immediately
    if (data.vault) {
      if (hasPin && !await verifyVaultPin(optionalPin || sessionPin || "")) return {};
      const v = data.vault || {};
      try {
        const secret = hasPin && (optionalPin || sessionPin)
          ? (optionalPin || sessionPin)
          : await getOrCreateDeviceMasterSecret();
        const envelope = await encryptVaultData(v, secret);
        await chrome.storage.local.set({ vaultEncrypted: envelope });
        await chrome.storage.local.remove("vault");
      } catch (_) {}
      sessionDecryptedVault = v;
      return { ...v };
    }

    return {};
  }

  /**
   * Saves the vault object into chrome.storage.local encrypted with AES-GCM-256.
   */
  async function saveVault(vaultData, optionalPin) {
    expireSession();
    const merged = { ...(vaultData || {}) };

    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
      return false;
    }

    const hasPin = await hasVaultPin();
    const passphrase = hasPin
      ? (optionalPin || sessionPin)
      : await getOrCreateDeviceMasterSecret();

    if (!passphrase) {
      throw new Error("Vault is locked: PIN required to save encrypted vault");
    }

    const envelope = await encryptVaultData(merged, passphrase);
    await chrome.storage.local.set({ vaultEncrypted: envelope });
    // Ensure the legacy plaintext copy is removed from storage.
    await chrome.storage.local.remove("vault");
    sessionDecryptedVault = merged;
    return true;
  }

  /**
   * Stores or updates a specific key-value pair in the vault, encrypting it immediately.
   */
  async function setVaultField(key, value, optionalPin) {
    if (!key) return false;
    const cleanKey = String(key).trim().toLowerCase().replace(/[\s-]+/g, "_");
    const vault = await getVault(optionalPin);
    vault[cleanKey] = String(value !== undefined && value !== null ? value : "").trim();
    await saveVault(vault, optionalPin);
    return true;
  }

  /**
   * Deletes a specific key from the vault and re-encrypts the updated vault.
   */
  async function deleteVaultField(key, optionalPin) {
    if (!key) return false;
    const vault = await getVault(optionalPin);
    const cleanKey = String(key).trim();
    const normalizedKey = cleanKey.toLowerCase().replace(/[\s-]+/g, "_");
    let found = false;
    if (Object.prototype.hasOwnProperty.call(vault, cleanKey)) {
      delete vault[cleanKey];
      found = true;
    }
    if (Object.prototype.hasOwnProperty.call(vault, normalizedKey)) {
      delete vault[normalizedKey];
      found = true;
    }
    if (found) {
      await saveVault(vault, optionalPin);
      return true;
    }
    return false;
  }

  /**
   * Resets the vault to the default mission profile.
   */
  async function resetVaultToDefault(optionalPin) {
    await saveVault({ ...DEFAULT_MISSION_VAULT }, optionalPin);
    return true;
  }

  /**
   * Wipes all entries from the vault.
   */
  async function clearVault(optionalPin) {
    await saveVault({}, optionalPin);
    return true;
  }

  /**
   * Resolves a vault field type to the user's stored real value.
   */
  async function resolveVaultField(fieldType) {
    if (!fieldType) return "";
    const vault = await getVault();
    const normalizedKey = (fieldType || "").toLowerCase().trim().replace(/[\s-]+/g, "_");
    const directKey = (fieldType || "").toLowerCase().trim();
    const mappedKey = VAULT_KEY_MAP[normalizedKey] || VAULT_KEY_MAP[directKey] || normalizedKey;
    return vault[mappedKey] || vault[directKey] || "";
  }

  /**
   * Checks whether a vault PIN has been configured in local storage.
   */
  async function hasVaultPin() {
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
      return false;
    }
    const data = await chrome.storage.local.get(["vaultPinHash", "vaultSalt"]);
    return Boolean(data.vaultPinHash && data.vaultSalt);
  }

  /**
   * Verifies a provided PIN against the stored PBKDF2-SHA256 verifier.
   * Transparently upgrades legacy single-round SHA-256 PIN hashes on successful verification.
   */
  async function verifyVaultPin(pin) {
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
      return false;
    }
    const data = await chrome.storage.local.get(["vaultPinHash", "vaultSalt"]);
    if (!data.vaultPinHash || !data.vaultSalt) {
      return true; // No PIN configured
    }
    if (!pin) return false;
    const stored = String(data.vaultPinHash);
    if (stored.startsWith(PIN_HASH_PREFIX)) {
      const parts = stored.slice(PIN_HASH_PREFIX.length).split("$");
      if (parts.length !== 2) return false;
      const iterations = Number(parts[0]);
      const computed = await hashPin(pin, data.vaultSalt, iterations);
      return constantTimeEqual(computed, stored);
    }
    // Legacy single-round SHA-256 hash — verify, then migrate immediately on match.
    const legacyComputed = await legacySha256Pin(pin, data.vaultSalt);
    if (!constantTimeEqual(legacyComputed, stored)) return false;
    try {
      const upgraded = await hashPin(pin, data.vaultSalt, PBKDF2_ITERATIONS);
      await chrome.storage.local.set({ vaultPinHash: upgraded });
    } catch (_) {}
    return true;
  }

  /**
   * Unlocks the vault with user's PIN, decrypting the AES-GCM envelope and caching in memory.
   */
  async function unlockVaultWithPin(pin) {
    const cleanPin = String(pin || "").trim();
    const ok = await verifyVaultPin(cleanPin);
    if (!ok) return { success: false, error: "Incorrect PIN" };

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      const data = await chrome.storage.local.get("vaultEncrypted");
      if (data.vaultEncrypted) {
        try {
          const decrypted = await decryptVaultData(data.vaultEncrypted, cleanPin);
          sessionDecryptedVault = Object.assign({}, decrypted);
          cachePin(cleanPin);
          return { success: true, vault: sessionDecryptedVault };
        } catch (e) {
          return { success: false, error: "Decryption failed: corrupted ciphertext or bad PIN" };
        }
      }
    }
    cachePin(cleanPin);
    sessionDecryptedVault = await getVault(cleanPin);
    return { success: true, vault: sessionDecryptedVault };
  }

  /**
   * Locks the vault and clears in-memory decrypted fields and cached PIN reference.
   * Note: JavaScript strings are immutable and cannot be guaranteed zeroized in V8 heap,
   * so references are wiped and overwritten as a best-effort hygiene step.
   */
  function lockVault() {
    clearTimeout(lockTimer);
    lockTimer = null;
    unlockedUntil = 0;
    sessionPin = null;
    if (sessionDecryptedVault && typeof sessionDecryptedVault === "object") {
      for (const k of Object.keys(sessionDecryptedVault)) {
        sessionDecryptedVault[k] = "";
        delete sessionDecryptedVault[k];
      }
    }
    sessionDecryptedVault = null;
  }

  function isVaultUnlockedInMemory() {
    expireSession();
    return Boolean(sessionDecryptedVault !== null);
  }

  /**
   * Sets or updates the vault PIN and re-encrypts the vault with the new PIN.
   */
  async function setVaultPin(pin, optionalCurrentPin) {
    if (!pin || typeof pin !== "string" || pin.trim().length < 4) {
      throw new Error("Vault PIN must be at least 4 characters long");
    }
    const cleanPin = pin.trim();
    const currentData = await getVault(optionalCurrentPin);
    const salt = generateSalt();
    const hash = await hashPin(cleanPin, salt);

    // Encrypt vault with user's new PIN
    const envelope = await encryptVaultData(currentData, cleanPin);

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      await chrome.storage.local.set({
        vaultEncrypted: envelope,
        vaultPinHash: hash,
        vaultSalt: salt
      });
      await chrome.storage.local.remove("vault");
    }

    cachePin(cleanPin);
    sessionDecryptedVault = currentData;
    return true;
  }

  /**
   * Removes the vault PIN protection, re-encrypting the vault with the device master key.
   */
  async function removeVaultPin(currentPin) {
    const hasPin = await hasVaultPin();
    if (!hasPin) return true;
    const ok = await verifyVaultPin(currentPin);
    if (!ok) {
      throw new Error("Incorrect current PIN");
    }

    const currentData = await getVault(currentPin);
    const deviceKey = await getOrCreateDeviceMasterSecret();
    const envelope = await encryptVaultData(currentData, deviceKey);

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      await chrome.storage.local.set({ vaultEncrypted: envelope });
      await chrome.storage.local.remove(["vaultPinHash", "vaultSalt", "vault"]);
    }

    sessionPin = null;
    sessionDecryptedVault = currentData;
    return true;
  }

  /**
   * Returns metadata about the current vault encryption state.
   */
  async function getVaultEncryptionStatus() {
    const hasPin = await hasVaultPin();
    return {
      encrypted: true,
      cipher: "AES-GCM-256",
      kdf: "PBKDF2-SHA256",
      iterations: PBKDF2_ITERATIONS,
      autoLockMinutes: getAutoLockMinutes(),
      hasPin,
      isUnlocked: sessionDecryptedVault !== null || !hasPin,
      pinHashAlgorithm: "PBKDF2-HMAC-SHA256"
    };
  }

  const VaultManager = {
    DEFAULT_MISSION_VAULT,
    getVault,
    saveVault,
    resolveVaultField,
    setVaultField,
    deleteVaultField,
    resetVaultToDefault,
    clearVault,
    generateSalt,
    hashPin,
    legacySha256Pin,
    hasVaultPin,
    verifyVaultPin,
    unlockVaultWithPin,
    lockVault,
    setAutoLockMinutes,
    getAutoLockMinutes,
    isVaultUnlockedInMemory,
    setVaultPin,
    removeVaultPin,
    encryptVaultData,
    decryptVaultData,
    getVaultEncryptionStatus,
    VAULT_KEY_MAP
  };

  global.DEFAULT_MISSION_VAULT = DEFAULT_MISSION_VAULT;
  global.VaultManager = VaultManager;
  global.getVault = getVault;
  global.saveVault = saveVault;
  global.resolveVaultField = resolveVaultField;
  global.setVaultField = setVaultField;
  global.deleteVaultField = deleteVaultField;
  global.resetVaultToDefault = resetVaultToDefault;
  global.clearVault = clearVault;
  global.hasVaultPin = hasVaultPin;
  global.verifyVaultPin = verifyVaultPin;
  global.unlockVaultWithPin = unlockVaultWithPin;
  global.lockVault = lockVault;
  global.isVaultUnlockedInMemory = isVaultUnlockedInMemory;
  global.setVaultPin = setVaultPin;
  global.removeVaultPin = removeVaultPin;
  global.encryptVaultData = encryptVaultData;
  global.decryptVaultData = decryptVaultData;
  global.getVaultEncryptionStatus = getVaultEncryptionStatus;
  global.VAULT_KEY_MAP = VAULT_KEY_MAP;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = VaultManager;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
