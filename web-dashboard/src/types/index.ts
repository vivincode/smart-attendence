export type Role = 'STUDENT' | 'TEACHER' | 'TUTOR' | 'ADMIN';

export interface User {
  id: string;
  username: string;
  name: string;
  email: string;
  role: Role;
  studentId?: string;
  teacherId?: string;
  tutorId?: string;
  adminId?: string;
  classId?: string;
  className?: string;
  rollNumber?: number;
  biometricEnabled?: boolean;
}

export type NetworkStatus = 'ONLINE' | 'LOCAL_NETWORK' | 'OFFLINE';

export type SessionState = 'NOT_STARTED' | 'ACTIVE' | 'PAUSED' | 'CLOSED';

export interface Period {
  id: string;
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: number;
  is_lunch: number;
}

export interface TimetableEntry {
  id: string;
  timetable_version_id: string;
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  period_number: number;
  subject_id: string;
  teacher_id: string;
  class_id: string;
  room: string;
  subject_name?: string;
  subject_code?: string;
  teacher_name?: string;
  teacher_code?: string;
  start_time?: string;
  end_time?: string;
}

export interface TimetableVersion {
  id: string;
  class_id: string;
  version_number: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  created_by: string;
  created_by_name?: string;
  published_at?: string;
  notes?: string;
  created_at: string;
  total_periods?: number;
}

export interface StudentAttendanceStatus {
  id: string;
  studentId: string;
  rollNumber: number;
  name: string;
  status: 'PRESENT' | 'ABSENT' | 'NOT_MARKED';
  time: string | null;
  authentication: string | null;
}

export interface SessionLiveStats {
  sessionId: string;
  sessionStatus: SessionState;
  total: number;
  present: number;
  absent: number;
  notMarked: number;
  percentage: number;
  students: StudentAttendanceStatus[];
}

export interface ESP32Device {
  id: string;
  device_name: string;
  device_id: string;
  ip_address: string;
  mac_address: string;
  firmware_version: string;
  classroom: string;
  status: 'ONLINE' | 'OFFLINE' | 'SYNCING';
  last_heartbeat: string;
  last_sync: string;
}

export interface AuditLog {
  id: string;
  user_id: string;
  user_name?: string;
  username?: string;
  role: string;
  action: string;
  description: string;
  ip_address: string;
  device_info: string;
  created_at: string;
}
