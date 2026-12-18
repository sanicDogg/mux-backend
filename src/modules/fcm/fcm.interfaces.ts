export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface GoogleOAuthResponse {
  access_token: string;
  expires_in: number;
}

export interface GoogleOAuthResponse {
  access_token: string;
  expires_in: number;
}

export interface FcmSuccessResponse {
  name: string;
}

export interface FcmErrorResponse {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{
      '@type'?: string;
      errorCode?: string;
    }>;
  };
}

export interface IncomingFcmTokenPayload {
  fcmToken: string;
  deviceModel?: string;
  sdkInt?: number;
}
