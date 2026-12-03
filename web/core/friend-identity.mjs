/**
 * friend-identity.mjs — 好友码和 secret 的浏览器端小工具。
 *
 * 好友码是公开的 10 位能力码；secret 只留在本机，服务端只存
 * 它的 SHA-256。这里不碰网络，方便单测。
 */

export const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const FRIEND_CODE_LENGTH = 10;
export const MAX_FRIEND_NAME = 24;

const CODE_RE = new RegExp(
    `^[${FRIEND_CODE_ALPHABET}]{${FRIEND_CODE_LENGTH}}$`,
);

export function normalizeFriendCode(value) {
    const code = String(value ?? '')
        .replace(/[\s-]/g, '')
        .toUpperCase();
    return CODE_RE.test(code) ? code : '';
}

export function normalizeFriendName(value) {
    return String(value ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_FRIEND_NAME);
}

export function randomSecret() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return base64url(bytes);
}

export async function hashSecret(secret) {
    const data = new TextEncoder().encode(String(secret ?? ''));
    const digest = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function base64url(bytes) {
    let bin = '';
    for (const byte of bytes) bin += String.fromCharCode(byte);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
