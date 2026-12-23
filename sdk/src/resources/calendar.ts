import { ApiResource, CallOptions } from '../core/api-resource';
import type { HttpClient } from '../core/http-client';
import type { NoticeKind, NoticeStatus } from './notices';

export interface Holiday {
  date: string;
  name: string;
}

export interface CalendarAbsence {
  notice_id: number;
  employee_id: number;
  employee_name: string;
  department_name: string;
  reason_id: number;
  reason_description: string;
  kind: NoticeKind;
  status: Extract<NoticeStatus, 'approved' | 'pending'>;
  absence_start_date: string;
  absence_end_date: string;
  absence_start_time: string | null;
  absence_end_time: string | null;
  dates: string[];
}

export interface CalendarRange {
  from: string;
  to: string;
}

export interface CalendarQuery extends CalendarRange {
  company_id?: number;
  branch_id?: number;
  department_id?: number;
}

export interface Calendar extends CalendarRange {
  holidays: Holiday[];
  absences: CalendarAbsence[];
}

export class CalendarResource extends ApiResource {
  constructor(http: HttpClient) {
    super(http, '/calendar');
  }

  get(query: CalendarQuery, options: CallOptions = {}): Promise<Calendar> {
    return this.http.request<Calendar>(this.path, { query, signal: options.signal });
  }
}
