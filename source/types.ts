export type Env = {
  DB: D1Database;
  RECORDINGS: R2Bucket;
  AGENT_SHARED_KEY: string;
  FRONTEND_API_KEY: string;
  DEFAULT_POLL_INTERVAL_SECONDS: string;
};

export type CommandType = "AUDIO" | "VIDEO" | "PHOTO";
export type CameraFacing = "FRONT" | "BACK";
export type CommandStatus =
  | "pending"
  | "dispatched"
  | "started"
  | "completed"
  | "failed";

export interface DeviceRow {
  id: string;
  device_model: string | null;
  app_version: string | null;
  registered_at: number;
  last_seen_at: number;
}

export interface CommandRow {
  id: string;
  device_id: string;
  type: CommandType;
  duration_seconds: number;
  camera: CameraFacing;
  status: CommandStatus;
  message: string | null;
  file_key: string | null;
  mime_type: string | null;
  created_at: number;
  dispatched_at: number | null;
  started_at: number | null;
  completed_at: number | null;
}
