export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: number
          new_data: Json | null
          old_data: Json | null
          reason: string | null
          record_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      course_prerequisites: {
        Row: {
          course_id: string
          created_at: string
          prereq_course_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          prereq_course_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          prereq_course_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_prerequisites_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_prerequisites_prereq_course_id_fkey"
            columns: ["prereq_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_request_events: {
        Row: {
          action: string
          actor_id: string | null
          comment: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["request_status"] | null
          id: number
          request_id: string
          revision: number | null
          to_status: Database["public"]["Enums"]["request_status"] | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          comment?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["request_status"] | null
          id?: never
          request_id: string
          revision?: number | null
          to_status?: Database["public"]["Enums"]["request_status"] | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          comment?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["request_status"] | null
          id?: never
          request_id?: string
          revision?: number | null
          to_status?: Database["public"]["Enums"]["request_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "course_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "course_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      course_request_revisions: {
        Row: {
          created_at: string
          created_by: string
          data: Json
          id: string
          request_id: string
          revision: number
        }
        Insert: {
          created_at?: string
          created_by: string
          data: Json
          id?: string
          request_id: string
          revision: number
        }
        Update: {
          created_at?: string
          created_by?: string
          data?: Json
          id?: string
          request_id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "course_request_revisions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "course_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      course_requests: {
        Row: {
          course_id: string | null
          created_at: string
          current_revision: number
          deadline_at: string | null
          draft: Json
          faculty_id: string
          id: string
          is_demo: boolean
          requester_id: string
          retention_until: string
          status: Database["public"]["Enums"]["request_status"]
          updated_at: string
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          current_revision?: number
          deadline_at?: string | null
          draft?: Json
          faculty_id: string
          id?: string
          is_demo?: boolean
          requester_id?: string
          retention_until?: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          current_revision?: number
          deadline_at?: string | null
          draft?: Json
          faculty_id?: string
          id?: string
          is_demo?: boolean
          requester_id?: string
          retention_until?: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_requests_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_requests_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
      course_runs: {
        Row: {
          access: Database["public"]["Enums"]["access_type"]
          capacity: number | null
          category: string
          course_id: string
          created_at: string
          early_bird_price: number | null
          early_bird_until: string | null
          ends_on: string
          enroll_closes_at: string | null
          enroll_opens_at: string | null
          expected_reopen_on: string | null
          id: string
          is_demo: boolean
          level: string
          min_enrollment: number | null
          preview_video_url: string | null
          price: number
          reservation_minutes: number
          restricted_faculty_id: string | null
          starts_on: string
          status: Database["public"]["Enums"]["run_status"]
          status_changed_at: string | null
          status_reason: string | null
          term: string
          waitlist_enabled: boolean
          waitlist_limit: number | null
        }
        Insert: {
          access?: Database["public"]["Enums"]["access_type"]
          capacity?: number | null
          category?: string
          course_id: string
          created_at?: string
          early_bird_price?: number | null
          early_bird_until?: string | null
          ends_on: string
          enroll_closes_at?: string | null
          enroll_opens_at?: string | null
          expected_reopen_on?: string | null
          id?: string
          is_demo?: boolean
          level?: string
          min_enrollment?: number | null
          preview_video_url?: string | null
          price?: number
          reservation_minutes?: number
          restricted_faculty_id?: string | null
          starts_on: string
          status?: Database["public"]["Enums"]["run_status"]
          status_changed_at?: string | null
          status_reason?: string | null
          term: string
          waitlist_enabled?: boolean
          waitlist_limit?: number | null
        }
        Update: {
          access?: Database["public"]["Enums"]["access_type"]
          capacity?: number | null
          category?: string
          course_id?: string
          created_at?: string
          early_bird_price?: number | null
          early_bird_until?: string | null
          ends_on?: string
          enroll_closes_at?: string | null
          enroll_opens_at?: string | null
          expected_reopen_on?: string | null
          id?: string
          is_demo?: boolean
          level?: string
          min_enrollment?: number | null
          preview_video_url?: string | null
          price?: number
          reservation_minutes?: number
          restricted_faculty_id?: string | null
          starts_on?: string
          status?: Database["public"]["Enums"]["run_status"]
          status_changed_at?: string | null
          status_reason?: string | null
          term?: string
          waitlist_enabled?: boolean
          waitlist_limit?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "course_runs_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_runs_restricted_faculty_id_fkey"
            columns: ["restricted_faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          code: string
          created_at: string
          credits: number
          description: string
          faculty_id: string
          id: string
          is_demo: boolean
          is_public_preview: boolean
          lifecycle: string
          title_en: string
          title_th: string
        }
        Insert: {
          code: string
          created_at?: string
          credits?: number
          description?: string
          faculty_id: string
          id?: string
          is_demo?: boolean
          is_public_preview?: boolean
          lifecycle?: string
          title_en: string
          title_th: string
        }
        Update: {
          code?: string
          created_at?: string
          credits?: number
          description?: string
          faculty_id?: string
          id?: string
          is_demo?: boolean
          is_public_preview?: boolean
          lifecycle?: string
          title_en?: string
          title_th?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollment_transfers: {
        Row: {
          actor_id: string
          created_at: string
          credit_policy: Database["public"]["Enums"]["credit_policy"]
          from_enrollment_id: string
          from_run_id: string
          id: string
          progress_after: number
          progress_before: number
          reason: string
          to_enrollment_id: string
          to_run_id: string
          user_id: string
        }
        Insert: {
          actor_id: string
          created_at?: string
          credit_policy: Database["public"]["Enums"]["credit_policy"]
          from_enrollment_id: string
          from_run_id: string
          id?: string
          progress_after: number
          progress_before: number
          reason: string
          to_enrollment_id: string
          to_run_id: string
          user_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          credit_policy?: Database["public"]["Enums"]["credit_policy"]
          from_enrollment_id?: string
          from_run_id?: string
          id?: string
          progress_after?: number
          progress_before?: number
          reason?: string
          to_enrollment_id?: string
          to_run_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollment_transfers_from_enrollment_id_fkey"
            columns: ["from_enrollment_id"]
            isOneToOne: false
            referencedRelation: "run_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_transfers_from_run_id_fkey"
            columns: ["from_run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_transfers_to_enrollment_id_fkey"
            columns: ["to_enrollment_id"]
            isOneToOne: false
            referencedRelation: "run_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_transfers_to_run_id_fkey"
            columns: ["to_run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      faculties: {
        Row: {
          code: string
          color: string
          created_at: string
          id: string
          is_demo: boolean
          logo_url: string | null
          name_en: string
          name_th: string
          theme: string
          unit_type: string
        }
        Insert: {
          code: string
          color?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          logo_url?: string | null
          name_en: string
          name_th: string
          theme?: string
          unit_type?: string
        }
        Update: {
          code?: string
          color?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          logo_url?: string | null
          name_en?: string
          name_th?: string
          theme?: string
          unit_type?: string
        }
        Relationships: []
      }
      guest_sessions: {
        Row: {
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          expires_at: string
          id: string
          token_hash: string
        }
        Insert: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          expires_at: string
          id?: string
          token_hash: string
        }
        Update: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          token_hash?: string
        }
        Relationships: []
      }
      guest_views: {
        Row: {
          id: string
          lesson_id: string
          session_id: string
          viewed_at: string
        }
        Insert: {
          id?: string
          lesson_id: string
          session_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          lesson_id?: string
          session_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_views_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_views_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "guest_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_adapters: {
        Row: {
          key: string
          name_en: string
          name_th: string
          notes: string
          status: Database["public"]["Enums"]["integration_status"]
          updated_at: string
        }
        Insert: {
          key: string
          name_en: string
          name_th: string
          notes?: string
          status?: Database["public"]["Enums"]["integration_status"]
          updated_at?: string
        }
        Update: {
          key?: string
          name_en?: string
          name_th?: string
          notes?: string
          status?: Database["public"]["Enums"]["integration_status"]
          updated_at?: string
        }
        Relationships: []
      }
      learning_path_items: {
        Row: {
          child_path_id: string | null
          course_id: string | null
          id: string
          path_id: string
          position: number
          program_id: string | null
        }
        Insert: {
          child_path_id?: string | null
          course_id?: string | null
          id?: string
          path_id: string
          position?: number
          program_id?: string | null
        }
        Update: {
          child_path_id?: string | null
          course_id?: string | null
          id?: string
          path_id?: string
          position?: number
          program_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_items_child_path_id_fkey"
            columns: ["child_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_items_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_items_path_id_fkey"
            columns: ["path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_items_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_paths: {
        Row: {
          code: string
          created_at: string
          faculty_id: string
          id: string
          is_demo: boolean
          is_published: boolean
          title_en: string
          title_th: string
        }
        Insert: {
          code: string
          created_at?: string
          faculty_id: string
          id?: string
          is_demo?: boolean
          is_published?: boolean
          title_en?: string
          title_th: string
        }
        Update: {
          code?: string
          created_at?: string
          faculty_id?: string
          id?: string
          is_demo?: boolean
          is_published?: boolean
          title_en?: string
          title_th?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_paths_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_views: {
        Row: {
          id: string
          lesson_id: string
          source: string
          user_id: string
          viewed_at: string
        }
        Insert: {
          id?: string
          lesson_id: string
          source?: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          lesson_id?: string
          source?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_views_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          body: string
          course_id: string
          created_at: string
          id: string
          is_demo: boolean
          is_public: boolean
          position: number
          title_en: string
          title_th: string
          updated_at: string
        }
        Insert: {
          body?: string
          course_id: string
          created_at?: string
          id?: string
          is_demo?: boolean
          is_public?: boolean
          position?: number
          title_en?: string
          title_th: string
          updated_at?: string
        }
        Update: {
          body?: string
          course_id?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          is_public?: boolean
          position?: number
          title_en?: string
          title_th?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_jobs: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          dedupe_key: string
          deliver_by: string | null
          due_at: string
          id: string
          kind: string
          last_error: string | null
          run_id: string | null
          sent_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          dedupe_key: string
          deliver_by?: string | null
          due_at?: string
          id?: string
          kind: string
          last_error?: string | null
          run_id?: string | null
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          dedupe_key?: string
          deliver_by?: string | null
          due_at?: string
          id?: string
          kind?: string
          last_error?: string | null
          run_id?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_jobs_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          message_en: string
          message_th: string
          read_at: string | null
          request_id: string | null
          run_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message_en: string
          message_th: string
          read_at?: string | null
          request_id?: string | null
          run_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_en?: string
          message_th?: string
          read_at?: string | null
          request_id?: string | null
          run_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "course_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          amount: number
          detail: string | null
          gateway_ref: string
          id: string
          outcome: string | null
          received_at: string
          reservation_id: string | null
        }
        Insert: {
          amount: number
          detail?: string | null
          gateway_ref: string
          id?: string
          outcome?: string | null
          received_at?: string
          reservation_id?: string | null
        }
        Update: {
          amount?: number
          detail?: string | null
          gateway_ref?: string
          id?: string
          outcome?: string | null
          received_at?: string
          reservation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "seat_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          faculty_id: string | null
          full_name: string
          id: string
          is_demo: boolean
          locale: string
          status: Database["public"]["Enums"]["account_status"]
          status_reason: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          faculty_id?: string | null
          full_name?: string
          id: string
          is_demo?: boolean
          locale?: string
          status?: Database["public"]["Enums"]["account_status"]
          status_reason?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          faculty_id?: string | null
          full_name?: string
          id?: string
          is_demo?: boolean
          locale?: string
          status?: Database["public"]["Enums"]["account_status"]
          status_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
      program_courses: {
        Row: {
          course_id: string
          position: number
          program_id: string
          requirement: Database["public"]["Enums"]["requirement_type"]
        }
        Insert: {
          course_id: string
          position?: number
          program_id: string
          requirement?: Database["public"]["Enums"]["requirement_type"]
        }
        Update: {
          course_id?: string
          position?: number
          program_id?: string
          requirement?: Database["public"]["Enums"]["requirement_type"]
        }
        Relationships: [
          {
            foreignKeyName: "program_courses_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_courses_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          access: Database["public"]["Enums"]["access_type"]
          code: string
          created_at: string
          description: string
          faculty_id: string
          id: string
          is_demo: boolean
          is_published: boolean
          kind: Database["public"]["Enums"]["program_kind"]
          min_electives: number
          price: number
          restricted_faculty_id: string | null
          title_en: string
          title_th: string
        }
        Insert: {
          access?: Database["public"]["Enums"]["access_type"]
          code: string
          created_at?: string
          description?: string
          faculty_id: string
          id?: string
          is_demo?: boolean
          is_published?: boolean
          kind: Database["public"]["Enums"]["program_kind"]
          min_electives?: number
          price?: number
          restricted_faculty_id?: string | null
          title_en?: string
          title_th: string
        }
        Update: {
          access?: Database["public"]["Enums"]["access_type"]
          code?: string
          created_at?: string
          description?: string
          faculty_id?: string
          id?: string
          is_demo?: boolean
          is_published?: boolean
          kind?: Database["public"]["Enums"]["program_kind"]
          min_electives?: number
          price?: number
          restricted_faculty_id?: string | null
          title_en?: string
          title_th?: string
        }
        Relationships: [
          {
            foreignKeyName: "programs_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programs_restricted_faculty_id_fkey"
            columns: ["restricted_faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
      provisioning_jobs: {
        Row: {
          attempts: number
          course_id: string
          created_at: string
          external_id: string | null
          id: string
          last_error: string | null
          request_id: string
          status: Database["public"]["Enums"]["provisioning_status"]
          target: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          course_id: string
          created_at?: string
          external_id?: string | null
          id?: string
          last_error?: string | null
          request_id: string
          status?: Database["public"]["Enums"]["provisioning_status"]
          target?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          course_id?: string
          created_at?: string
          external_id?: string | null
          id?: string
          last_error?: string | null
          request_id?: string
          status?: Database["public"]["Enums"]["provisioning_status"]
          target?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provisioning_jobs_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provisioning_jobs_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "course_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      refund_jobs: {
        Row: {
          amount: number
          attempts: number
          created_at: string
          enrollment_id: string
          gateway_ref: string | null
          id: string
          last_error: string | null
          run_id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          attempts?: number
          created_at?: string
          enrollment_id: string
          gateway_ref?: string | null
          id?: string
          last_error?: string | null
          run_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          attempts?: number
          created_at?: string
          enrollment_id?: string
          gateway_ref?: string | null
          id?: string
          last_error?: string | null
          run_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "refund_jobs_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: true
            referencedRelation: "run_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_jobs_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      run_enrollments: {
        Row: {
          amount_paid: number
          completed_at: string | null
          created_at: string
          id: string
          over_quota: boolean
          override_by: string | null
          override_reason: string | null
          passed: boolean
          progress_pct: number
          run_id: string
          status: Database["public"]["Enums"]["enrollment_status"]
          status_reason: string | null
          updated_at: string
          user_id: string
          waitlist_seq: number | null
        }
        Insert: {
          amount_paid?: number
          completed_at?: string | null
          created_at?: string
          id?: string
          over_quota?: boolean
          override_by?: string | null
          override_reason?: string | null
          passed?: boolean
          progress_pct?: number
          run_id: string
          status?: Database["public"]["Enums"]["enrollment_status"]
          status_reason?: string | null
          updated_at?: string
          user_id: string
          waitlist_seq?: number | null
        }
        Update: {
          amount_paid?: number
          completed_at?: string | null
          created_at?: string
          id?: string
          over_quota?: boolean
          override_by?: string | null
          override_reason?: string | null
          passed?: boolean
          progress_pct?: number
          run_id?: string
          status?: Database["public"]["Enums"]["enrollment_status"]
          status_reason?: string | null
          updated_at?: string
          user_id?: string
          waitlist_seq?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "run_enrollments_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      run_interests: {
        Row: {
          created_at: string
          run_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          run_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          run_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_interests_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      seat_reservations: {
        Row: {
          amount_due: number
          created_at: string
          enrollment_id: string
          expires_at: string
          id: string
          run_id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_due: number
          created_at?: string
          enrollment_id: string
          expires_at: string
          id?: string
          run_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_due?: number
          created_at?: string
          enrollment_id?: string
          expires_at?: string
          id?: string
          run_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seat_reservations_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "run_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seat_reservations_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      submissions: {
        Row: {
          content: string
          course_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          content: string
          course_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          content?: string
          course_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "submissions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          course_id: string | null
          created_at: string
          faculty_id: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          faculty_id?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          faculty_id?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_set_account_status: {
        Args: {
          _reason: string
          _status: Database["public"]["Enums"]["account_status"]
          _target: string
        }
        Returns: undefined
      }
      admin_set_profile_faculty: {
        Args: { _faculty: string; _target: string }
        Returns: undefined
      }
      can_read_request: {
        Args: { _request: string; _uid: string }
        Returns: boolean
      }
      can_request_for: {
        Args: { _faculty: string; _uid: string }
        Returns: boolean
      }
      can_submit_course: {
        Args: { _course: string; _uid: string }
        Returns: boolean
      }
      can_teach_course: {
        Args: { _course: string; _uid: string }
        Returns: boolean
      }
      can_view_course: {
        Args: { _course: string; _uid: string }
        Returns: boolean
      }
      catalog_courses: {
        Args: never
        Returns: {
          code: string
          credits: number
          description: string
          faculty_id: string
          id: string
          is_demo: boolean
          title_en: string
          title_th: string
        }[]
      }
      course_faculty: { Args: { _course: string }; Returns: string }
      deliver_notification_jobs: { Args: never; Returns: number }
      enqueue_run_notification: {
        Args: {
          _deliver_within: string
          _key_suffix: string
          _kind: string
          _run: string
          _users: string[]
        }
        Returns: undefined
      }
      enroll_in_run: { Args: { _run: string }; Returns: Json }
      enrollment_state: { Args: { _enrollment: string }; Returns: Json }
      expire_reservations: { Args: { _run: string }; Returns: undefined }
      grant_seat: { Args: { _enrollment: string }; Returns: undefined }
      has_course_role: {
        Args: {
          _course: string
          _role: Database["public"]["Enums"]["app_role"]
          _uid: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _uid: string }; Returns: boolean }
      is_faculty_admin: {
        Args: { _faculty: string; _uid: string }
        Returns: boolean
      }
      is_observer_only: { Args: { _uid: string }; Returns: boolean }
      leave_enrollment: {
        Args: {
          _e: string
          _reason: string
          _status: Database["public"]["Enums"]["enrollment_status"]
        }
        Returns: undefined
      }
      my_enrollments: { Args: never; Returns: Json[] }
      notify_users: {
        Args: { _en: string; _request: string; _th: string; _users: string[] }
        Returns: undefined
      }
      path_faculty: { Args: { _path: string }; Returns: string }
      payment_confirm: {
        Args: { _amount: number; _gateway_ref: string; _reservation: string }
        Returns: string
      }
      program_faculty: { Args: { _program: string }; Returns: string }
      program_has_viewable_course: {
        Args: { _program: string; _uid: string }
        Returns: boolean
      }
      program_progress: { Args: { _program: string }; Returns: Json }
      promote_waitlist: { Args: { _run: string }; Returns: number }
      provisioning_claim: { Args: { _job: string }; Returns: Json }
      provisioning_finish: {
        Args: {
          _actor: string
          _error: string
          _external: string
          _job: string
          _ok: boolean
        }
        Returns: undefined
      }
      refund_record_attempt: {
        Args: {
          _actor: string
          _error: string
          _job: string
          _ref: string
          _status: string
        }
        Returns: undefined
      }
      request_transition: {
        Args: { _action: string; _comment?: string; _id: string }
        Returns: Database["public"]["Enums"]["request_status"]
      }
      run_course: { Args: { _run: string }; Returns: string }
      run_effective_price: { Args: { _run: string }; Returns: number }
      run_notification_tick: { Args: never; Returns: number }
      run_roster: {
        Args: { _run: string }
        Returns: {
          created_at: string
          email: string
          enrollment_id: string
          full_name: string
          over_quota: boolean
          override_reason: string
          progress_pct: number
          reason: string
          reserved_until: string
          status: Database["public"]["Enums"]["enrollment_status"]
          user_id: string
          waitlist_position: number
        }[]
      }
      run_stats: { Args: { _run: string }; Returns: Json }
      seats_taken: { Args: { _run: string }; Returns: number }
      session_ok: { Args: { _uid: string }; Returns: boolean }
      staff_cancel_enrollment: {
        Args: { _enrollment: string; _reason: string }
        Returns: Json
      }
      staff_override_enroll: {
        Args: {
          _email: string
          _over_quota?: boolean
          _reason: string
          _run: string
        }
        Returns: Json
      }
      sync_learner_role: {
        Args: { _course: string; _user: string }
        Returns: undefined
      }
      transfer_enrollment: {
        Args: {
          _enrollment: string
          _policy: Database["public"]["Enums"]["credit_policy"]
          _reason: string
          _to_run: string
        }
        Returns: Json
      }
      validate_request_data: {
        Args: { _id: string; d: Json }
        Returns: undefined
      }
      withdraw_enrollment: {
        Args: { _reason?: string; _run: string }
        Returns: Json
      }
    }
    Enums: {
      access_type: "free" | "paid" | "restricted"
      account_status: "pending" | "active" | "suspended" | "deleted"
      app_role:
        | "admin"
        | "instructor"
        | "learner"
        | "observer"
        | "faculty_admin"
      credit_policy: "carry_progress" | "reset" | "review"
      enrollment_status:
        | "pending"
        | "confirmed"
        | "waitlisted"
        | "ineligible"
        | "withdrawn"
        | "cancelled"
      integration_status: "demo" | "sandbox" | "connected" | "verified"
      program_kind: "curriculum" | "course_set" | "micro_module"
      provisioning_status:
        | "pending"
        | "running"
        | "succeeded"
        | "provisioning_failed"
      request_status:
        | "draft"
        | "submitted"
        | "faculty_review"
        | "central_review"
        | "approved"
        | "returned"
        | "rejected"
      requirement_type: "required" | "elective"
      run_status: "draft" | "open" | "closed" | "suspended" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      access_type: ["free", "paid", "restricted"],
      account_status: ["pending", "active", "suspended", "deleted"],
      app_role: ["admin", "instructor", "learner", "observer", "faculty_admin"],
      credit_policy: ["carry_progress", "reset", "review"],
      enrollment_status: [
        "pending",
        "confirmed",
        "waitlisted",
        "ineligible",
        "withdrawn",
        "cancelled",
      ],
      integration_status: ["demo", "sandbox", "connected", "verified"],
      program_kind: ["curriculum", "course_set", "micro_module"],
      provisioning_status: [
        "pending",
        "running",
        "succeeded",
        "provisioning_failed",
      ],
      request_status: [
        "draft",
        "submitted",
        "faculty_review",
        "central_review",
        "approved",
        "returned",
        "rejected",
      ],
      requirement_type: ["required", "elective"],
      run_status: ["draft", "open", "closed", "suspended", "cancelled"],
    },
  },
} as const
