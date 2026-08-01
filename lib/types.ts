export type EventKind = "one_to_one" | "group";
export type BookingStatus = "pending" | "confirmed" | "cancelled";

export type EventType = {
  id: string;
  host_id: string;
  slug: string;
  title: string;
  description: string;
  kind: EventKind;
  location: string;
  duration_minutes: number;
  slot_interval_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  minimum_notice_minutes: number;
  booking_horizon_days: number;
  group_capacity: number;
  is_published: boolean;
  create_google_meet?: boolean;
};

export type AvailabilityRule = {
  weekday: number;
  start_time: string;
  end_time: string;
};

export type DateAvailabilityOverride = {
  date: string;
  start_time: string;
  end_time: string;
};

export type DateAvailabilityException = {
  date: string;
  reason?: string;
};

export type Booking = {
  id: string;
  event_type_id: string;
  host_id: string;
  starts_at: string;
  ends_at: string;
  invitee_name: string;
  invitee_email: string;
  invitee_note: string;
  invitee_timezone: string;
  status: BookingStatus;
  management_token_hash: string;
  google_event_id: string | null;
  meeting_url?: string | null;
};

export type BusyInterval = { startsAt: Date; endsAt: Date };
export type DraftAction = {
  id: string;
  actionType: "create_event_type" | "update_availability" | "set_date_availability" | "close_date" | "create_booking";
  payload: Record<string, unknown>;
  expiresAt: string;
};
