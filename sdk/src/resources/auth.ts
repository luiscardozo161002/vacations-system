import { ApiResource, CallOptions } from '../core/api-resource';
import type { HttpClient } from '../core/http-client';
import type { AuthTokens } from '../core/token-storage';
import type { AccountStatus } from '../types/common';

export type LoginInput =
  | { email: string; username?: never; password: string }
  | { username: string; email?: never; password: string };

export interface SessionTokens extends AuthTokens {
  expiresIn: number;
}

export interface LoginResult extends SessionTokens {
  user: {
    user_id: number;
    username: string;
    email: string;
    role_id: number;
  };
  must_change_password: boolean;
}

export type ReviewAction = 'approve' | 'reject' | 'cancel';

export interface UserBranch {
  branch_id: number;
  company_id: number;
  company_name: string;
  company_logo: string | null;
  code: string;
  branch_name: string;
}

export interface CurrentUser {
  user_id: number;
  username: string;
  email: string;
  status: AccountStatus;
  last_login_at: string | null;
  review_actions: ReviewAction[];
  must_change_password: boolean;
  temporary_password_expires_at: string | null;
  role: {
    role_id: number;
    role_code: string;
    description: string;
  };
  employee: {
    employee_id: number;
    employee_number: string;
    employee_name: string;
    department_id: number;
    shift_id: number;
  } | null;
  branches: UserBranch[];
  permissions: string[];
}

export interface UpdateMeInput {
  username?: string;
  email?: string;
  currentPassword?: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface PasswordResetConfirmInput {
  token: string;
  newPassword: string;
}

export interface PasswordResetRequestResult {
  message: string;
}

export class AuthResource extends ApiResource {
  constructor(http: HttpClient) {
    super(http, '/auth');
  }

  async login(input: LoginInput): Promise<LoginResult> {
    const result = await this.http.request<LoginResult>(`${this.path}/login`, {
      method: 'POST',
      body: input,
      auth: false,
    });
    this.saveTokens(result);
    return result;
  }

  async logout(): Promise<void> {
    const refreshToken = this.http.storage.get()?.refreshToken;
    this.http.storage.set(null);

    if (refreshToken) {
      await this.http.request<void>(`${this.path}/logout`, { method: 'POST', body: { refreshToken }, auth: false });
    }
  }

  refresh(): Promise<boolean> {
    return this.http.refreshSession();
  }

  isAuthenticated(): boolean {
    return this.http.storage.get() !== null;
  }

  me(options: CallOptions = {}): Promise<CurrentUser> {
    return this.http.request<CurrentUser>(`${this.path}/me`, { signal: options.signal });
  }

  updateMe(input: UpdateMeInput): Promise<CurrentUser> {
    return this.http.request<CurrentUser>(`${this.path}/me`, { method: 'PATCH', body: input });
  }

  async changePassword(input: ChangePasswordInput): Promise<SessionTokens> {
    const result = await this.http.request<SessionTokens>(`${this.path}/me/password`, { method: 'POST', body: input });
    this.saveTokens(result);
    return result;
  }

  requestPasswordReset(email: string): Promise<PasswordResetRequestResult> {
    return this.http.request<PasswordResetRequestResult>(`${this.path}/password-reset/request`, {
      method: 'POST',
      body: { email },
      auth: false,
    });
  }

  confirmPasswordReset(input: PasswordResetConfirmInput): Promise<{ message: string }> {
    return this.http.request<{ message: string }>(`${this.path}/password-reset/confirm`, {
      method: 'POST',
      body: input,
      auth: false,
    });
  }

  private saveTokens({ accessToken, refreshToken }: AuthTokens): void {
    this.http.storage.set({ accessToken, refreshToken });
  }
}
