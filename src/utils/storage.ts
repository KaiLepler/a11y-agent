import type { AuditRecord } from '../types/audit';

const AUDITS_KEY = 'clearcheck_saved_audits_v1';
const THEME_KEY = 'clearcheck_theme_v1';

export function loadSavedAudits(): AuditRecord[] {
  try {
    const raw = localStorage.getItem(AUDITS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveAudits(audits: AuditRecord[]): void {
  try {
    localStorage.setItem(AUDITS_KEY, JSON.stringify(audits.slice(0, 12)));
  } catch {
    // ignore storage quota errors
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 200);
}
