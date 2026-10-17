const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname || 'localhost'}:5000/api`;

export function getAuthToken(): string | null {
  return localStorage.getItem('smart_attendance_token');
}

export function setAuthToken(token: string): void {
  localStorage.setItem('smart_attendance_token', token);
}

export function clearAuthToken(): void {
  localStorage.removeItem('smart_attendance_token');
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMsg = 'An error occurred';
    try {
      const data = await response.json();
      errorMsg = data.message || errorMsg;
    } catch {
      errorMsg = `Server error ${response.status}: ${response.statusText}`;
    }
    throw new Error(errorMsg);
  }

  return response.json();
}

export const api = {
  // Auth
  login: (credentials: any) => request<any>('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),
  getProfile: () => request<any>('/auth/me'),
  logout: () => request<any>('/auth/logout', { method: 'POST' }),

  // Attendance & Sessions
  getCurrentPeriod: (classId = 'class-ece-c') => request<any>(`/current-period?classId=${classId}`),
  getCurrentSession: (classId = 'class-ece-c', period?: number) => request<any>(`/attendance/session/current?classId=${classId}${period !== undefined ? `&period=${period}` : ''}`),
  getLiveSessionStats: (sessionId: string) => request<any>(`/attendance/session/${sessionId}/live`),
  startSession: (data: any) => request<any>('/attendance/start', { method: 'POST', body: JSON.stringify(data) }),
  pauseSession: (sessionId: string) => request<any>('/attendance/pause', { method: 'POST', body: JSON.stringify({ sessionId }) }),
  resumeSession: (sessionId: string) => request<any>('/attendance/resume', { method: 'POST', body: JSON.stringify({ sessionId }) }),
  closeSession: (sessionId: string) => request<any>('/attendance/close', { method: 'POST', body: JSON.stringify({ sessionId }) }),
  activateManualSession: (data: any) => request<any>('/attendance/manual/activate', { method: 'POST', body: JSON.stringify(data) }),
  extendManualSession: (sessionId: string, additionalMinutes = 5) => request<any>('/attendance/manual/extend', { method: 'POST', body: JSON.stringify({ sessionId, additionalMinutes }) }),
  closeManualSession: (sessionId: string) => request<any>('/attendance/manual/close', { method: 'POST', body: JSON.stringify({ sessionId }) }),
  markAttendance: (data: any) => request<any>('/attendance', { method: 'POST', body: JSON.stringify(data) }),
  markFirstSession: (data: any) => request<any>('/attendance/first-session', { method: 'POST', body: JSON.stringify(data) }),
  markSecondSession: (data: any) => request<any>('/attendance/second-session', { method: 'POST', body: JSON.stringify(data) }),
  manualStudentAttendance: (data: {
    studentId: string;
    classId?: string;
    period?: number;
    date?: string;
    status?: string;
    firstSession?: string;
    secondSession?: string;
    reason: string;
  }) => request<any>('/attendance/manual', { method: 'POST', body: JSON.stringify(data) }),
  getTodayAttendance: (classId?: string) => request<any>(`/attendance/today${classId ? `?classId=${classId}` : ''}`),
  getStudentAttendance: (studentId: string) => request<any>(`/attendance/student/${studentId}`),

  // Authoritative Time Sync & Demo Speed
  getTime: () => request<any>('/time'),
  syncTime: (data: { date: string; time: string; source?: string }) => request<any>('/time', { method: 'POST', body: JSON.stringify(data) }),
  setTimeSpeed: (speed: number) => request<any>('/time/speed', { method: 'POST', body: JSON.stringify({ speed }) }),

  // Timetable
  getActiveTimetable: (classId = 'class-ece-c') => request<any>(`/timetable?classId=${classId}`),
  getTimetableDraft: (classId = 'class-ece-c') => request<any>(`/timetable/draft?classId=${classId}`),
  saveTimetableDraft: (data: any) => request<any>('/timetable/draft', { method: 'POST', body: JSON.stringify(data) }),
  publishTimetable: (classId = 'class-ece-c', notes?: string) => request<any>('/timetable/publish', { method: 'POST', body: JSON.stringify({ classId, notes }) }),
  getTimetableVersions: (classId = 'class-ece-c') => request<any>(`/timetable/versions?classId=${classId}`),
  restoreTimetableVersion: (versionId: string, classId = 'class-ece-c') => request<any>(`/timetable/restore/${versionId}`, { method: 'POST', body: JSON.stringify({ classId }) }),
  getTimetableMetadata: () => request<any>('/timetable/metadata'),
  importTimetable: (data: { classId?: string; format: 'csv' | 'json'; content: string; autoSaveDraft?: boolean; autoPublish?: boolean }) =>
    request<any>('/timetable/import', { method: 'POST', body: JSON.stringify(data) }),
  getTimetableDiff: (classId = 'class-ece-c', oldVersionId?: string, newVersionId?: string) => {
    const params = new URLSearchParams({ classId });
    if (oldVersionId) params.set('oldVersionId', oldVersionId);
    if (newVersionId) params.set('newVersionId', newVersionId);
    return request<any>(`/timetable/diff?${params.toString()}`);
  },

  // Students & Directory CRUD
  getStudents: (classId = 'class-ece-c') => request<any>(`/students?classId=${classId}`),
  getStudentById: (id: string) => request<any>(`/students/${id}`),
  createStudent: (data: any) => request<any>('/students', { method: 'POST', body: JSON.stringify(data) }),
  updateStudent: (id: string, data: any) => request<any>(`/students/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStudent: (id: string) => request<any>(`/students/${id}`, { method: 'DELETE' }),
  resetStudentPassword: (id: string, newPassword: string) =>
    request<any>(`/students/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ password: newPassword, newPassword }) }),
  resetStudentDevice: (id: string) =>
    request<any>(`/students/${id}/reset-device`, { method: 'POST' }),
  getDeviceBindings: (classId = 'class-ece-c') =>
    request<any>(`/device/list?classId=${classId}`),
  revokeStudentDevice: (studentRegisterNo: string, reason = 'Admin revoked device binding') =>
    request<any>('/device/revoke', {
      method: 'POST',
      body: JSON.stringify({ studentRegisterNo, reason })
    }),

  // Reports & Analytics
  getDailyReport: (date?: string, classId = 'class-ece-c') => request<any>(`/reports/daily?classId=${classId}${date ? `&date=${date}` : ''}`),
  getWeeklyReport: (classId = 'class-ece-c', startDate?: string) =>
    request<any>(`/reports/weekly?classId=${classId}${startDate ? `&startDate=${startDate}` : ''}`),
  getPeriodReport: (classId = 'class-ece-c', date?: string, period?: number) =>
    request<any>(`/reports/period?classId=${classId}${date ? `&date=${date}` : ''}${period ? `&period=${period}` : ''}`),
  getHeatmap: (classId = 'class-ece-c', date?: string) =>
    request<any>(`/reports/heatmap?classId=${classId}${date ? `&date=${date}` : ''}`),
  getStudentReport: (classId = 'class-ece-c') => request<any>(`/reports/student?classId=${classId}`),
  getSubjectReport: (classId = 'class-ece-c') => request<any>(`/reports/subject?classId=${classId}`),
  getAnalytics: (params: { classId?: string; timeRange?: string; subjectId?: string } = {}) => {
    const cleanParams: Record<string, string> = {};
    Object.entries(params).forEach(([k, v]) => { if (v) cleanParams[k] = String(v); });
    return request<any>(`/reports/analytics?${new URLSearchParams(cleanParams).toString()}`);
  },
  getFilteredRecords: (params: Record<string, any> = {}) => {
    const cleanParams: Record<string, string> = {};
    Object.entries(params).forEach(([k, v]) => { if (v) cleanParams[k] = String(v); });
    return request<any>(`/reports/records?${new URLSearchParams(cleanParams).toString()}`);
  },
  exportReportCsvUrl: (date?: string, classId = 'class-ece-c', period?: number | string) =>
    `${API_BASE_URL}/reports/export/csv?classId=${classId}${date ? `&date=${date}` : ''}${period ? `&period=${period}` : ''}`,
  exportFilteredCsvUrl: (params: Record<string, any> = {}) => {
    const cleanParams: Record<string, string> = {};
    Object.entries(params).forEach(([k, v]) => { if (v) cleanParams[k] = String(v); });
    return `${API_BASE_URL}/reports/export/csv?${new URLSearchParams(cleanParams).toString()}`;
  },

  // ESP32 Devices & Gateway
  getDevices: () => request<any>('/esp32/devices'),
  getEsp32Health: () => request<any>('/health'),
  getEsp32CurrentPeriod: (classId = 'class-ece-c') => request<any>(`/current-period?classId=${classId}`),
  getEsp32Dashboard: () => request<any>('/dashboard'),

  // Admin
  getAdminStats: () => request<any>('/admin/stats'),
  getAuditLogs: (limit = 100) => request<any>(`/admin/audit-logs?limit=${limit}`),
  getPeriods: () => request<any>('/admin/periods'),
  createPeriod: (data: any) => request<any>('/admin/periods', { method: 'POST', body: JSON.stringify(data) }),
  updatePeriod: (id: string, data: any) => request<any>(`/admin/periods/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deletePeriod: (id: string) => request<any>(`/admin/periods/${id}`, { method: 'DELETE' }),
  getSettings: () => request<any>('/admin/settings'),
  updateSetting: (key: string, value: string) => request<any>('/admin/settings', { method: 'PUT', body: JSON.stringify({ key, value }) }),
  getTeachers: () => request<any>('/admin/teachers'),
  getTutors: () => request<any>('/admin/tutors'),

  // Demo Simulation
  simulateCheckin: (studentId?: string) => request<any>('/demo/simulate-checkin', { method: 'POST', body: JSON.stringify({ studentId }) }),
  resetDemo: () => request<any>('/demo/reset', { method: 'POST' }),

  // Network Status Check
  checkBackendHealth: async (): Promise<boolean> => {
    try {
      const res = await fetch(`http://${window.location.hostname || 'localhost'}:5000/api/health`, {
        method: 'GET',
        cache: 'no-cache',
        signal: AbortSignal.timeout(2000)
      });
      return res.ok;
    } catch {
      return false;
    }
  }
};
