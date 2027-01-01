/** Company settings, as GET /system/settings returns them. */
export type CompanySettings = {
  daily_max_hours: number;
  weekly_max_hours: number;
  weekly_average_max_hours: number;
  daily_rest_hours: number;
  weekly_rest_hours: number;
  incomplete_after_hours: number;
  long_shift_warning_min: number;
  remote_max_days_per_week: number | null;
  default_first_reminder_min: number;
  default_second_reminder_min: number;
  default_clock_out_reminder_min: number;
  anonymize_after_years: number;
  updated_at: string | null;
};

export type SettingKey = Exclude<keyof CompanySettings, "updated_at">;
