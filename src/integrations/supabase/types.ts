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
      ai_chunks: {
        Row: {
          content: string
          course_id: string
          created_at: string
          embedding: string
          id: string
          lesson_id: string | null
          ord: number
          page: number | null
          source_id: string
        }
        Insert: {
          content: string
          course_id: string
          created_at?: string
          embedding: string
          id?: string
          lesson_id?: string | null
          ord: number
          page?: number | null
          source_id: string
        }
        Update: {
          content?: string
          course_id?: string
          created_at?: string
          embedding?: string
          id?: string
          lesson_id?: string | null
          ord?: number
          page?: number | null
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chunks_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chunks_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chunks_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "ai_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          course_id: string
          created_at: string
          id: string
          last_at: string
          mode: string
          title: string
          user_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          last_at?: string
          mode: string
          title?: string
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          last_at?: string
          mode?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_course_settings: {
        Row: {
          course_id: string
          enabled: boolean
          min_similarity: number
          monthly_token_budget: number
          price_in_per_m: number | null
          price_out_per_m: number | null
          retention_days: number
          updated_at: string
          updated_by: string | null
          user_hourly_limit: number
        }
        Insert: {
          course_id: string
          enabled?: boolean
          min_similarity?: number
          monthly_token_budget?: number
          price_in_per_m?: number | null
          price_out_per_m?: number | null
          retention_days?: number
          updated_at?: string
          updated_by?: string | null
          user_hourly_limit?: number
        }
        Update: {
          course_id?: string
          enabled?: boolean
          min_similarity?: number
          monthly_token_budget?: number
          price_in_per_m?: number | null
          price_out_per_m?: number | null
          retention_days?: number
          updated_at?: string
          updated_by?: string | null
          user_hourly_limit?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_course_settings_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: true
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_drafts: {
        Row: {
          citations: Json
          course_id: string
          created_at: string
          created_by: string
          decided_at: string | null
          decided_by: string | null
          id: string
          kind: string
          note: string | null
          payload: Json
          published_ref: string | null
          status: string
          topic: string
        }
        Insert: {
          citations?: Json
          course_id: string
          created_at?: string
          created_by: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          kind: string
          note?: string | null
          payload: Json
          published_ref?: string | null
          status?: string
          topic: string
        }
        Update: {
          citations?: Json
          course_id?: string
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          payload?: Json
          published_ref?: string | null
          status?: string
          topic?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_drafts_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_faq_reports: {
        Row: {
          course_id: string
          created_at: string
          created_by: string
          data: Json
          id: string
          period_days: number
          sample_size: number
        }
        Insert: {
          course_id: string
          created_at?: string
          created_by: string
          data: Json
          id?: string
          period_days: number
          sample_size: number
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string
          data?: Json
          id?: string
          period_days?: number
          sample_size?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_faq_reports_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          citations: Json
          content: string
          conversation_id: string
          created_at: string
          id: string
          refusal_reason: string | null
          refused: boolean
          role: string
          tokens_in: number
          tokens_out: number
        }
        Insert: {
          citations?: Json
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          refusal_reason?: string | null
          refused?: boolean
          role: string
          tokens_in?: number
          tokens_out?: number
        }
        Update: {
          citations?: Json
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          refusal_reason?: string | null
          refused?: boolean
          role?: string
          tokens_in?: number
          tokens_out?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_sources: {
        Row: {
          approved_at: string
          approved_by: string | null
          asset_id: string | null
          body: string | null
          chunk_count: number
          course_id: string
          created_at: string
          error: string | null
          id: string
          ingested_at: string | null
          is_demo: boolean
          kind: string
          lesson_id: string | null
          page_count: number | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          approved_at?: string
          approved_by?: string | null
          asset_id?: string | null
          body?: string | null
          chunk_count?: number
          course_id: string
          created_at?: string
          error?: string | null
          id?: string
          ingested_at?: string | null
          is_demo?: boolean
          kind: string
          lesson_id?: string | null
          page_count?: number | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          approved_at?: string
          approved_by?: string | null
          asset_id?: string | null
          body?: string | null
          chunk_count?: number
          course_id?: string
          created_at?: string
          error?: string | null
          id?: string
          ingested_at?: string | null
          is_demo?: boolean
          kind?: string
          lesson_id?: string | null
          page_count?: number | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_sources_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_sources_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_sources_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage: {
        Row: {
          course_id: string
          created_at: string
          id: string
          kind: string
          model: string
          tokens_in: number
          tokens_out: number
          user_id: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          kind: string
          model: string
          tokens_in?: number
          tokens_out?: number
          user_id?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          kind?: string
          model?: string
          tokens_in?: number
          tokens_out?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string
          body: string
          course_id: string | null
          created_at: string
          created_by: string
          delivered_at: string | null
          faculty_id: string | null
          id: string
          is_demo: boolean
          publish_at: string
          run_id: string | null
          target_role: string
          title: string
        }
        Insert: {
          audience: string
          body: string
          course_id?: string | null
          created_at?: string
          created_by: string
          delivered_at?: string | null
          faculty_id?: string | null
          id?: string
          is_demo?: boolean
          publish_at?: string
          run_id?: string | null
          target_role?: string
          title: string
        }
        Update: {
          audience?: string
          body?: string
          course_id?: string | null
          created_at?: string
          created_by?: string
          delivered_at?: string | null
          faculty_id?: string | null
          id?: string
          is_demo?: boolean
          publish_at?: string
          run_id?: string | null
          target_role?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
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
      assignment_submissions: {
        Row: {
          assignment_id: string
          body: string
          created_at: string
          feedback: string | null
          files: Json
          graded_at: string | null
          graded_by: string | null
          id: string
          is_late: boolean
          rubric_scores: Json | null
          score: number | null
          status: string
          submitted_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          assignment_id: string
          body?: string
          created_at?: string
          feedback?: string | null
          files?: Json
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          is_late?: boolean
          rubric_scores?: Json | null
          score?: number | null
          status?: string
          submitted_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assignment_id?: string
          body?: string
          created_at?: string
          feedback?: string | null
          files?: Json
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          is_late?: boolean
          rubric_scores?: Json | null
          score?: number | null
          status?: string
          submitted_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_submissions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          allow_late: boolean
          course_id: string
          created_at: string
          created_by: string | null
          due_at: string
          id: string
          instructions: string
          is_demo: boolean
          late_until: string | null
          max_files: number
          opens_at: string | null
          rubric: Json
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          allow_late?: boolean
          course_id: string
          created_at?: string
          created_by?: string | null
          due_at: string
          id?: string
          instructions?: string
          is_demo?: boolean
          late_until?: string | null
          max_files?: number
          opens_at?: string | null
          rubric?: Json
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          allow_late?: boolean
          course_id?: string
          created_at?: string
          created_by?: string | null
          due_at?: string
          id?: string
          instructions?: string
          is_demo?: boolean
          late_until?: string | null
          max_files?: number
          opens_at?: string | null
          rubric?: Json
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      attempt_events: {
        Row: {
          attempt_id: string
          client_at: string | null
          detail: string | null
          id: number
          kind: string
          occurred_at: string
          user_id: string
        }
        Insert: {
          attempt_id: string
          client_at?: string | null
          detail?: string | null
          id?: never
          kind: string
          occurred_at?: string
          user_id: string
        }
        Update: {
          attempt_id?: string
          client_at?: string | null
          detail?: string | null
          id?: never
          kind?: string
          occurred_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attempt_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "quiz_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_is_test: boolean
          actor_label: string | null
          created_at: string
          id: number
          new_data: Json | null
          old_data: Json | null
          reason: string | null
          record_id: string | null
          source_event_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          actor_is_test?: boolean
          actor_label?: string | null
          created_at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          source_event_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_is_test?: boolean
          actor_label?: string | null
          created_at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          source_event_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      backup_jobs: {
        Row: {
          agent_id: string
          checksum: string | null
          data_point_at: string | null
          error: string | null
          expires_at: string | null
          external_id: string
          finished_at: string | null
          id: string
          location: string | null
          received_at: string
          size_bytes: number | null
          started_at: string
          status: string
          target: string
        }
        Insert: {
          agent_id: string
          checksum?: string | null
          data_point_at?: string | null
          error?: string | null
          expires_at?: string | null
          external_id: string
          finished_at?: string | null
          id?: string
          location?: string | null
          received_at?: string
          size_bytes?: number | null
          started_at: string
          status: string
          target: string
        }
        Update: {
          agent_id?: string
          checksum?: string | null
          data_point_at?: string | null
          error?: string | null
          expires_at?: string | null
          external_id?: string
          finished_at?: string | null
          id?: string
          location?: string | null
          received_at?: string
          size_bytes?: number | null
          started_at?: string
          status?: string
          target?: string
        }
        Relationships: [
          {
            foreignKeyName: "backup_jobs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ops_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      bundle_rules: {
        Row: {
          created_at: string
          discount_pct: number
          id: string
          is_active: boolean
          is_demo: boolean
          min_items: number
          name_en: string
          name_th: string
        }
        Insert: {
          created_at?: string
          discount_pct: number
          id?: string
          is_active?: boolean
          is_demo?: boolean
          min_items: number
          name_en?: string
          name_th: string
        }
        Update: {
          created_at?: string
          discount_pct?: number
          id?: string
          is_active?: boolean
          is_demo?: boolean
          min_items?: number
          name_en?: string
          name_th?: string
        }
        Relationships: []
      }
      certificate_counters: {
        Row: {
          n: number
          prefix: string
          year: number
        }
        Insert: {
          n?: number
          prefix: string
          year: number
        }
        Update: {
          n?: number
          prefix?: string
          year?: number
        }
        Relationships: []
      }
      certificate_templates: {
        Row: {
          accent_color: string
          active: boolean
          body_th: string
          course_id: string | null
          created_at: string
          created_by: string | null
          faculty_id: string
          id: string
          is_demo: boolean
          kind: string
          logo_path: string | null
          name: string
          number_prefix: string
          primary_color: string
          program_id: string | null
          public_name_mode: string
          signers: Json
          title_en: string
          title_th: string
          updated_at: string
        }
        Insert: {
          accent_color?: string
          active?: boolean
          body_th?: string
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          faculty_id: string
          id?: string
          is_demo?: boolean
          kind: string
          logo_path?: string | null
          name: string
          number_prefix?: string
          primary_color?: string
          program_id?: string | null
          public_name_mode?: string
          signers?: Json
          title_en?: string
          title_th?: string
          updated_at?: string
        }
        Update: {
          accent_color?: string
          active?: boolean
          body_th?: string
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          faculty_id?: string
          id?: string
          is_demo?: boolean
          kind?: string
          logo_path?: string | null
          name?: string
          number_prefix?: string
          primary_color?: string
          program_id?: string | null
          public_name_mode?: string
          signers?: Json
          title_en?: string
          title_th?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificate_templates_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificate_templates_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificate_templates_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      certificates: {
        Row: {
          course_id: string | null
          faculty_id: string
          id: string
          is_demo: boolean
          issued_at: string
          issued_by: string
          kind: string
          program_id: string | null
          recipient_name: string
          ref_id: string
          replaces: string | null
          run_id: string | null
          serial: string
          snapshot: Json
          status: string
          status_changed_at: string | null
          status_changed_by: string | null
          status_reason: string | null
          superseded_by: string | null
          template_id: string
          title_en: string
          title_th: string
          user_id: string
          verify_code: string
        }
        Insert: {
          course_id?: string | null
          faculty_id: string
          id?: string
          is_demo?: boolean
          issued_at?: string
          issued_by: string
          kind: string
          program_id?: string | null
          recipient_name: string
          ref_id: string
          replaces?: string | null
          run_id?: string | null
          serial: string
          snapshot: Json
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          superseded_by?: string | null
          template_id: string
          title_en: string
          title_th: string
          user_id: string
          verify_code: string
        }
        Update: {
          course_id?: string | null
          faculty_id?: string
          id?: string
          is_demo?: boolean
          issued_at?: string
          issued_by?: string
          kind?: string
          program_id?: string | null
          recipient_name?: string
          ref_id?: string
          replaces?: string | null
          run_id?: string | null
          serial?: string
          snapshot?: Json
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          superseded_by?: string | null
          template_id?: string
          title_en?: string
          title_th?: string
          user_id?: string
          verify_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificates_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_replaces_fkey"
            columns: ["replaces"]
            isOneToOne: false
            referencedRelation: "certificates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "certificates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "certificate_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_members: {
        Row: {
          added_by: string | null
          joined_at: string
          removed_at: string | null
          room_id: string
          user_id: string
        }
        Insert: {
          added_by?: string | null
          joined_at?: string
          removed_at?: string | null
          room_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          joined_at?: string
          removed_at?: string | null
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_members_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          id: string
          room_id: string
          sender_id: string
        }
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          room_id: string
          sender_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          room_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_rooms: {
        Row: {
          course_id: string
          created_at: string
          created_by: string
          id: string
          kind: string
          name: string
        }
        Insert: {
          course_id: string
          created_at?: string
          created_by: string
          id?: string
          kind: string
          name: string
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_rooms_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_items: {
        Row: {
          certificate_id: string
          collection_id: string
          position: number
        }
        Insert: {
          certificate_id: string
          collection_id: string
          position?: number
        }
        Update: {
          certificate_id?: string
          collection_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "collection_items_certificate_id_fkey"
            columns: ["certificate_id"]
            isOneToOne: false
            referencedRelation: "certificates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "credential_collections"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          faculty_id: string | null
          id: string
          is_active: boolean
          is_demo: boolean
          kind: string
          max_uses: number | null
          min_subtotal: number
          per_user_limit: number
          run_id: string | null
          valid_from: string | null
          valid_until: string | null
          value: number
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          faculty_id?: string | null
          id?: string
          is_active?: boolean
          is_demo?: boolean
          kind: string
          max_uses?: number | null
          min_subtotal?: number
          per_user_limit?: number
          run_id?: string | null
          valid_from?: string | null
          valid_until?: string | null
          value: number
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          faculty_id?: string | null
          id?: string
          is_active?: boolean
          is_demo?: boolean
          kind?: string
          max_uses?: number | null
          min_subtotal?: number
          per_user_limit?: number
          run_id?: string | null
          valid_from?: string | null
          valid_until?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "coupons_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupons_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      course_chapters: {
        Row: {
          block_id: string | null
          course_id: string
          created_at: string
          id: string
          is_demo: boolean
          position: number
          source: string
          status: string
          title_en: string
          title_th: string
          updated_at: string
        }
        Insert: {
          block_id?: string | null
          course_id: string
          created_at?: string
          id?: string
          is_demo?: boolean
          position?: number
          source?: string
          status?: string
          title_en?: string
          title_th: string
          updated_at?: string
        }
        Update: {
          block_id?: string | null
          course_id?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          position?: number
          source?: string
          status?: string
          title_en?: string
          title_th?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_chapters_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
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
          access_days: number | null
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
          access_days?: number | null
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
          access_days?: number | null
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
          content_source: string
          created_at: string
          credits: number
          description: string
          external_course_key: string | null
          faculty_id: string
          id: string
          is_demo: boolean
          is_public_preview: boolean
          last_synced_at: string | null
          lifecycle: string
          sync_error: string | null
          thumbnail_alt: string
          thumbnail_focus: string
          thumbnail_url: string | null
          title_en: string
          title_th: string
        }
        Insert: {
          code: string
          content_source?: string
          created_at?: string
          credits?: number
          description?: string
          external_course_key?: string | null
          faculty_id: string
          id?: string
          is_demo?: boolean
          is_public_preview?: boolean
          last_synced_at?: string | null
          lifecycle?: string
          sync_error?: string | null
          thumbnail_alt?: string
          thumbnail_focus?: string
          thumbnail_url?: string | null
          title_en: string
          title_th: string
        }
        Update: {
          code?: string
          content_source?: string
          created_at?: string
          credits?: number
          description?: string
          external_course_key?: string | null
          faculty_id?: string
          id?: string
          is_demo?: boolean
          is_public_preview?: boolean
          last_synced_at?: string | null
          lifecycle?: string
          sync_error?: string | null
          thumbnail_alt?: string
          thumbnail_focus?: string
          thumbnail_url?: string | null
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
      credential_collections: {
        Row: {
          created_at: string
          id: string
          is_public: boolean
          slug: string
          title: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_public?: boolean
          slug?: string
          title: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_public?: boolean
          slug?: string
          title?: string
          user_id?: string
        }
        Relationships: []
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
      forum_posts: {
        Row: {
          author_id: string
          body: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          edited_at: string | null
          id: string
          thread_id: string
        }
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          edited_at?: string | null
          id?: string
          thread_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          edited_at?: string | null
          id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_threads: {
        Row: {
          accepted_post_id: string | null
          author_id: string
          body: string
          course_id: string
          created_at: string
          id: string
          is_demo: boolean
          is_locked: boolean
          kind: string
          title: string
          updated_at: string
        }
        Insert: {
          accepted_post_id?: string | null
          author_id?: string
          body: string
          course_id: string
          created_at?: string
          id?: string
          is_demo?: boolean
          is_locked?: boolean
          kind?: string
          title: string
          updated_at?: string
        }
        Update: {
          accepted_post_id?: string | null
          author_id?: string
          body?: string
          course_id?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          is_locked?: boolean
          kind?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_threads_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_appeal_events: {
        Row: {
          actor_id: string | null
          appeal_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
        }
        Insert: {
          actor_id?: string | null
          appeal_id: string
          created_at?: string
          id?: string
          kind: string
          note?: string | null
        }
        Update: {
          actor_id?: string | null
          appeal_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grade_appeal_events_appeal_id_fkey"
            columns: ["appeal_id"]
            isOneToOne: false
            referencedRelation: "grade_appeals"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_appeals: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          evidence: Json
          id: string
          reason: string
          run_id: string
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          evidence?: Json
          id?: string
          reason: string
          run_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          evidence?: Json
          id?: string
          reason?: string
          run_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grade_appeals_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_change_requests: {
        Row: {
          appeal_id: string | null
          approver_id: string | null
          created_at: string
          decided_at: string | null
          decision_note: string | null
          from_version: number
          id: string
          new_letter: string
          new_total: number
          reason: string
          requested_by: string
          run_id: string
          status: string
          user_id: string
        }
        Insert: {
          appeal_id?: string | null
          approver_id?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          from_version: number
          id?: string
          new_letter: string
          new_total: number
          reason: string
          requested_by: string
          run_id: string
          status?: string
          user_id: string
        }
        Update: {
          appeal_id?: string | null
          approver_id?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          from_version?: number
          id?: string
          new_letter?: string
          new_total?: number
          reason?: string
          requested_by?: string
          run_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grade_change_requests_appeal_id_fkey"
            columns: ["appeal_id"]
            isOneToOne: false
            referencedRelation: "grade_appeals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grade_change_requests_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_components: {
        Row: {
          created_at: string
          id: string
          max_score: number
          name: string
          run_id: string
          sort_order: number
          source: string
          source_id: string | null
          weight: number
        }
        Insert: {
          created_at?: string
          id?: string
          max_score?: number
          name: string
          run_id: string
          sort_order?: number
          source?: string
          source_id?: string | null
          weight: number
        }
        Update: {
          created_at?: string
          id?: string
          max_score?: number
          name?: string
          run_id?: string
          sort_order?: number
          source?: string
          source_id?: string | null
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "grade_components_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_jobs: {
        Row: {
          actor_id: string | null
          error_rows: number
          errors: Json
          file_name: string | null
          finished_at: string | null
          id: string
          kind: string
          ok_rows: number
          run_id: string
          started_at: string
          status: string
          target: string | null
          total_rows: number
        }
        Insert: {
          actor_id?: string | null
          error_rows?: number
          errors?: Json
          file_name?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          ok_rows?: number
          run_id: string
          started_at?: string
          status?: string
          target?: string | null
          total_rows?: number
        }
        Update: {
          actor_id?: string | null
          error_rows?: number
          errors?: Json
          file_name?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          ok_rows?: number
          run_id?: string
          started_at?: string
          status?: string
          target?: string | null
          total_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "grade_jobs_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_results: {
        Row: {
          computed_at: string
          letter: string
          run_id: string
          total: number
          user_id: string
          z: number | null
        }
        Insert: {
          computed_at?: string
          letter: string
          run_id: string
          total: number
          user_id: string
          z?: number | null
        }
        Update: {
          computed_at?: string
          letter?: string
          run_id?: string
          total?: number
          user_id?: string
          z?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "grade_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_scores: {
        Row: {
          component_id: string
          score: number
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          component_id: string
          score: number
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          component_id?: string
          score?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grade_scores_component_id_fkey"
            columns: ["component_id"]
            isOneToOne: false
            referencedRelation: "grade_components"
            referencedColumns: ["id"]
          },
        ]
      }
      gradebooks: {
        Row: {
          appeal_days: number
          certified_at: string | null
          certified_by: string | null
          curve_cutoffs: Json
          curve_min_n: number
          cutoffs: Json
          mode: string
          published_at: string | null
          published_by: string | null
          return_reason: string | null
          run_id: string
          scale_type: string
          stats: Json | null
          status: string
          su_pass: number
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          appeal_days?: number
          certified_at?: string | null
          certified_by?: string | null
          curve_cutoffs?: Json
          curve_min_n?: number
          cutoffs?: Json
          mode?: string
          published_at?: string | null
          published_by?: string | null
          return_reason?: string | null
          run_id: string
          scale_type?: string
          stats?: Json | null
          status?: string
          su_pass?: number
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          appeal_days?: number
          certified_at?: string | null
          certified_by?: string | null
          curve_cutoffs?: Json
          curve_min_n?: number
          cutoffs?: Json
          mode?: string
          published_at?: string | null
          published_by?: string | null
          return_reason?: string | null
          run_id?: string
          scale_type?: string
          stats?: Json | null
          status?: string
          su_pass?: number
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gradebooks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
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
      helpdesk_tickets: {
        Row: {
          body: string
          category: string
          created_at: string
          id: string
          replied_by: string | null
          role_context: string
          staff_reply: string | null
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          category?: string
          created_at?: string
          id?: string
          replied_by?: string | null
          role_context?: string
          staff_reply?: string | null
          status?: string
          subject: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          id?: string
          replied_by?: string | null
          role_context?: string
          staff_reply?: string | null
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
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
      learner_course_activity: {
        Row: {
          course_id: string
          last_active_at: string | null
          last_event_at: string | null
          user_id: string
        }
        Insert: {
          course_id: string
          last_active_at?: string | null
          last_event_at?: string | null
          user_id: string
        }
        Update: {
          course_id?: string
          last_active_at?: string | null
          last_event_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learner_course_activity_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_activity_daily: {
        Row: {
          active_seconds: number
          course_id: string
          day: string
          events: number
          user_id: string
        }
        Insert: {
          active_seconds?: number
          course_id: string
          day: string
          events?: number
          user_id: string
        }
        Update: {
          active_seconds?: number
          course_id?: string
          day?: string
          events?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_activity_daily_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_events: {
        Row: {
          client_time: string
          course_id: string
          detail: Json
          event_id: string
          event_type: string
          lesson_id: string | null
          server_time: string
          user_id: string
        }
        Insert: {
          client_time: string
          course_id: string
          detail?: Json
          event_id: string
          event_type: string
          lesson_id?: string | null
          server_time?: string
          user_id: string
        }
        Update: {
          client_time?: string
          course_id?: string
          detail?: Json
          event_id?: string
          event_type?: string
          lesson_id?: string | null
          server_time?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_events_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_events_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_outcomes: {
        Row: {
          code: string
          course_id: string
          created_at: string
          description: string
          id: string
        }
        Insert: {
          code: string
          course_id: string
          created_at?: string
          description: string
          id?: string
        }
        Update: {
          code?: string
          course_id?: string
          created_at?: string
          description?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_outcomes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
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
      learning_sessions: {
        Row: {
          active_seconds: number
          beats: number
          course_id: string
          credited_beats: number
          id: string
          last_beat_at: string
          lesson_id: string | null
          started_at: string
          user_id: string
        }
        Insert: {
          active_seconds?: number
          beats?: number
          course_id: string
          credited_beats?: number
          id: string
          last_beat_at?: string
          lesson_id?: string | null
          started_at?: string
          user_id: string
        }
        Update: {
          active_seconds?: number
          beats?: number
          course_id?: string
          credited_beats?: number
          id?: string
          last_beat_at?: string
          lesson_id?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_sessions_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_entries: {
        Row: {
          account: string
          channel: string | null
          course_id: string | null
          credit: number
          debit: number
          entry_group: string
          entry_type: string
          faculty_id: string | null
          gateway: string | null
          id: number
          is_demo: boolean
          memo: string | null
          occurred_at: string
          order_id: string | null
          order_item_id: string | null
          payment_id: string | null
          refund_job_id: string | null
          run_id: string | null
        }
        Insert: {
          account: string
          channel?: string | null
          course_id?: string | null
          credit?: number
          debit?: number
          entry_group: string
          entry_type: string
          faculty_id?: string | null
          gateway?: string | null
          id?: number
          is_demo?: boolean
          memo?: string | null
          occurred_at?: string
          order_id?: string | null
          order_item_id?: string | null
          payment_id?: string | null
          refund_job_id?: string | null
          run_id?: string | null
        }
        Update: {
          account?: string
          channel?: string | null
          course_id?: string | null
          credit?: number
          debit?: number
          entry_group?: string
          entry_type?: string
          faculty_id?: string | null
          gateway?: string | null
          id?: number
          is_demo?: boolean
          memo?: string | null
          occurred_at?: string
          order_id?: string | null
          order_item_id?: string | null
          payment_id?: string | null
          refund_job_id?: string | null
          run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_refund_job_id_fkey"
            columns: ["refund_job_id"]
            isOneToOne: false
            referencedRelation: "refund_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_completions: {
        Row: {
          completed_at: string
          lesson_id: string
          source: string
          user_id: string
        }
        Insert: {
          completed_at?: string
          lesson_id: string
          source?: string
          user_id: string
        }
        Update: {
          completed_at?: string
          lesson_id?: string
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_completions_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_notes: {
        Row: {
          body: string
          created_at: string
          id: string
          lesson_id: string
          t_seconds: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          lesson_id: string
          t_seconds?: number | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          lesson_id?: string
          t_seconds?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_notes_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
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
          allow_offline: boolean
          asset_id: string | null
          block_id: string | null
          body: string
          chapter_id: string | null
          course_id: string
          created_at: string
          id: string
          is_demo: boolean
          is_public: boolean
          kind: string
          position: number
          prerequisite_lesson_id: string | null
          release_at: string | null
          source: string
          status: string
          title_en: string
          title_th: string
          updated_at: string
          video_url: string | null
        }
        Insert: {
          allow_offline?: boolean
          asset_id?: string | null
          block_id?: string | null
          body?: string
          chapter_id?: string | null
          course_id: string
          created_at?: string
          id?: string
          is_demo?: boolean
          is_public?: boolean
          kind?: string
          position?: number
          prerequisite_lesson_id?: string | null
          release_at?: string | null
          source?: string
          status?: string
          title_en?: string
          title_th: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          allow_offline?: boolean
          asset_id?: string | null
          block_id?: string | null
          body?: string
          chapter_id?: string | null
          course_id?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          is_public?: boolean
          kind?: string
          position?: number
          prerequisite_lesson_id?: string | null
          release_at?: string | null
          source?: string
          status?: string
          title_en?: string
          title_th?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lessons_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "course_chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_prerequisite_lesson_id_fkey"
            columns: ["prerequisite_lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      live_sessions: {
        Row: {
          course_id: string
          created_at: string
          created_by: string
          duration_minutes: number
          external_meeting_id: string | null
          id: string
          join_url: string | null
          provider: string
          recording_status: string
          starts_at: string
          title: string
        }
        Insert: {
          course_id: string
          created_at?: string
          created_by?: string
          duration_minutes?: number
          external_meeting_id?: string | null
          id?: string
          join_url?: string | null
          provider: string
          recording_status?: string
          starts_at: string
          title: string
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string
          duration_minutes?: number
          external_meeting_id?: string | null
          id?: string
          join_url?: string | null
          provider?: string
          recording_status?: string
          starts_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      load_test_runs: {
        Row: {
          cpu_peak_pct: number | null
          created_at: string
          duration_s: number | null
          environment: string
          error_rate: number | null
          id: string
          max_vus: number | null
          mem_peak_pct: number | null
          p50_ms: number | null
          p95_ms: number | null
          p99_ms: number | null
          raw_summary: Json
          requests: number | null
          rps: number | null
          scenario: string
          started_at: string | null
          target_users: number
          thresholds_passed: boolean | null
          tier: string | null
          tool: string
          uploaded_by: string
        }
        Insert: {
          cpu_peak_pct?: number | null
          created_at?: string
          duration_s?: number | null
          environment: string
          error_rate?: number | null
          id?: string
          max_vus?: number | null
          mem_peak_pct?: number | null
          p50_ms?: number | null
          p95_ms?: number | null
          p99_ms?: number | null
          raw_summary: Json
          requests?: number | null
          rps?: number | null
          scenario: string
          started_at?: string | null
          target_users: number
          thresholds_passed?: boolean | null
          tier?: string | null
          tool?: string
          uploaded_by?: string
        }
        Update: {
          cpu_peak_pct?: number | null
          created_at?: string
          duration_s?: number | null
          environment?: string
          error_rate?: number | null
          id?: string
          max_vus?: number | null
          mem_peak_pct?: number | null
          p50_ms?: number | null
          p95_ms?: number | null
          p99_ms?: number | null
          raw_summary?: Json
          requests?: number | null
          rps?: number | null
          scenario?: string
          started_at?: string | null
          target_users?: number
          thresholds_passed?: boolean | null
          tier?: string | null
          tool?: string
          uploaded_by?: string
        }
        Relationships: []
      }
      media_assets: {
        Row: {
          course_id: string
          created_at: string
          error: string | null
          id: string
          is_demo: boolean
          kind: string
          mime: string
          original_name: string
          size_bytes: number
          status: string
          storage_path: string
          stream_path: string | null
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          error?: string | null
          id?: string
          is_demo?: boolean
          kind: string
          mime: string
          original_name: string
          size_bytes: number
          status?: string
          storage_path: string
          stream_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          error?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          mime?: string
          original_name?: string
          size_bytes?: number
          status?: string
          storage_path?: string
          stream_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_course_id_fkey"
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
          ref_id: string | null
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
          ref_id?: string | null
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
          ref_id?: string | null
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
      notification_preferences: {
        Row: {
          channels: Json
          quiet_end: string | null
          quiet_start: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          channels?: Json
          quiet_end?: string | null
          quiet_start?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          channels?: Json
          quiet_end?: string | null
          quiet_start?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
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
      official_grades: {
        Row: {
          actor_id: string | null
          approved_by: string | null
          change_request_id: string | null
          created_at: string
          id: string
          is_current: boolean
          letter: string
          reason: string | null
          run_id: string
          total: number
          user_id: string
          version: number
        }
        Insert: {
          actor_id?: string | null
          approved_by?: string | null
          change_request_id?: string | null
          created_at?: string
          id?: string
          is_current?: boolean
          letter: string
          reason?: string | null
          run_id: string
          total: number
          user_id: string
          version: number
        }
        Update: {
          actor_id?: string | null
          approved_by?: string | null
          change_request_id?: string | null
          created_at?: string
          id?: string
          is_current?: boolean
          letter?: string
          reason?: string | null
          run_id?: string
          total?: number
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "official_grades_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_agents: {
        Row: {
          agent_version: string | null
          created_at: string
          created_by: string | null
          hostname: string | null
          id: string
          last_seen_at: string | null
          name: string
          revoked_at: string | null
          role: string
          token_hash: string
          token_hint: string
        }
        Insert: {
          agent_version?: string | null
          created_at?: string
          created_by?: string | null
          hostname?: string | null
          id?: string
          last_seen_at?: string | null
          name: string
          revoked_at?: string | null
          role?: string
          token_hash: string
          token_hint: string
        }
        Update: {
          agent_version?: string | null
          created_at?: string
          created_by?: string | null
          hostname?: string | null
          id?: string
          last_seen_at?: string | null
          name?: string
          revoked_at?: string | null
          role?: string
          token_hash?: string
          token_hint?: string
        }
        Relationships: []
      }
      ops_alerts: {
        Row: {
          agent_id: string | null
          attempts: number
          created_at: string
          dedupe_key: string
          email_status: string
          id: string
          kind: string
          last_error: string | null
          line_status: string
          message: string
          resolved_at: string | null
          severity: string
        }
        Insert: {
          agent_id?: string | null
          attempts?: number
          created_at?: string
          dedupe_key: string
          email_status?: string
          id?: string
          kind: string
          last_error?: string | null
          line_status?: string
          message: string
          resolved_at?: string | null
          severity: string
        }
        Update: {
          agent_id?: string | null
          attempts?: number
          created_at?: string
          dedupe_key?: string
          email_status?: string
          id?: string
          kind?: string
          last_error?: string | null
          line_status?: string
          message?: string
          resolved_at?: string | null
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "ops_alerts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ops_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_metrics: {
        Row: {
          agent_id: string
          collected_at: string
          cpu_pct: number | null
          disk_pct: number | null
          id: number
          load1: number | null
          mem_pct: number | null
          queue_depth: number | null
          received_at: string
          services: Json
        }
        Insert: {
          agent_id: string
          collected_at: string
          cpu_pct?: number | null
          disk_pct?: number | null
          id?: never
          load1?: number | null
          mem_pct?: number | null
          queue_depth?: number | null
          received_at?: string
          services?: Json
        }
        Update: {
          agent_id?: string
          collected_at?: string
          cpu_pct?: number | null
          disk_pct?: number | null
          id?: never
          load1?: number | null
          mem_pct?: number | null
          queue_depth?: number | null
          received_at?: string
          services?: Json
        }
        Relationships: [
          {
            foreignKeyName: "ops_metrics_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ops_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_settings: {
        Row: {
          backup_retention_days: number
          cpu_alert_pct: number
          disk_alert_pct: number
          id: boolean
          line_target: string | null
          log_retention_days: number
          mem_alert_pct: number
          queue_alert: number
          rpo_minutes: number
          rto_minutes: number
          stale_minutes: number
          updated_at: string
        }
        Insert: {
          backup_retention_days?: number
          cpu_alert_pct?: number
          disk_alert_pct?: number
          id?: boolean
          line_target?: string | null
          log_retention_days?: number
          mem_alert_pct?: number
          queue_alert?: number
          rpo_minutes?: number
          rto_minutes?: number
          stale_minutes?: number
          updated_at?: string
        }
        Update: {
          backup_retention_days?: number
          cpu_alert_pct?: number
          disk_alert_pct?: number
          id?: boolean
          line_target?: string | null
          log_retention_days?: number
          mem_alert_pct?: number
          queue_alert?: number
          rpo_minutes?: number
          rto_minutes?: number
          stale_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          bundle_discount: number
          coupon_discount: number
          course_id: string
          created_at: string
          enrollment_id: string
          faculty_id: string
          id: string
          net_amount: number
          order_id: string
          outcome: string | null
          refunded_amount: number
          reservation_id: string
          run_id: string
          unit_price: number
          vat_amount: number
        }
        Insert: {
          bundle_discount?: number
          coupon_discount?: number
          course_id: string
          created_at?: string
          enrollment_id: string
          faculty_id: string
          id?: string
          net_amount: number
          order_id: string
          outcome?: string | null
          refunded_amount?: number
          reservation_id: string
          run_id: string
          unit_price: number
          vat_amount?: number
        }
        Update: {
          bundle_discount?: number
          coupon_discount?: number
          course_id?: string
          created_at?: string
          enrollment_id?: string
          faculty_id?: string
          id?: string
          net_amount?: number
          order_id?: string
          outcome?: string | null
          refunded_amount?: number
          reservation_id?: string
          run_id?: string
          unit_price?: number
          vat_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "run_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "seat_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "course_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          bundle_discount: number
          bundle_rule_id: string | null
          buyer: Json
          channel: string
          coupon_discount: number
          coupon_id: string | null
          created_at: string
          currency: string
          expires_at: string
          fee_estimate: number
          id: string
          is_demo: boolean
          order_no: string
          paid_at: string | null
          refunded_amount: number
          status: string
          subtotal: number
          total: number
          updated_at: string
          user_id: string
          vat_amount: number
          vat_rate: number
        }
        Insert: {
          bundle_discount?: number
          bundle_rule_id?: string | null
          buyer?: Json
          channel: string
          coupon_discount?: number
          coupon_id?: string | null
          created_at?: string
          currency?: string
          expires_at: string
          fee_estimate?: number
          id?: string
          is_demo?: boolean
          order_no: string
          paid_at?: string | null
          refunded_amount?: number
          status?: string
          subtotal: number
          total: number
          updated_at?: string
          user_id: string
          vat_amount?: number
          vat_rate?: number
        }
        Update: {
          bundle_discount?: number
          bundle_rule_id?: string | null
          buyer?: Json
          channel?: string
          coupon_discount?: number
          coupon_id?: string | null
          created_at?: string
          currency?: string
          expires_at?: string
          fee_estimate?: number
          id?: string
          is_demo?: boolean
          order_no?: string
          paid_at?: string | null
          refunded_amount?: number
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string
          vat_amount?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_bundle_rule_id_fkey"
            columns: ["bundle_rule_id"]
            isOneToOne: false
            referencedRelation: "bundle_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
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
      payment_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          gateway: string
          id: string
          received_at: string
          result: Json | null
          signature_valid: boolean
        }
        Insert: {
          event_id: string
          event_type: string
          gateway: string
          id?: string
          received_at?: string
          result?: Json | null
          signature_valid: boolean
        }
        Update: {
          event_id?: string
          event_type?: string
          gateway?: string
          id?: string
          received_at?: string
          result?: Json | null
          signature_valid?: boolean
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          channel: string | null
          currency: string
          environment: string
          fee: number
          gateway: string
          gateway_ref: string
          id: string
          is_demo: boolean
          order_id: string | null
          raw: Json
          received_at: string
          status: string
        }
        Insert: {
          amount: number
          channel?: string | null
          currency: string
          environment: string
          fee?: number
          gateway: string
          gateway_ref: string
          id?: string
          is_demo?: boolean
          order_id?: string | null
          raw?: Json
          received_at?: string
          status: string
        }
        Update: {
          amount?: number
          channel?: string | null
          currency?: string
          environment?: string
          fee?: number
          gateway?: string
          gateway_ref?: string
          id?: string
          is_demo?: boolean
          order_id?: string | null
          raw?: Json
          received_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      pdf_annotations: {
        Row: {
          body: string
          color: string
          created_at: string
          id: string
          lesson_id: string
          page: number
          user_id: string
          x: number
          y: number
        }
        Insert: {
          body: string
          color?: string
          created_at?: string
          id?: string
          lesson_id: string
          page: number
          user_id?: string
          x: number
          y: number
        }
        Update: {
          body?: string
          color?: string
          created_at?: string
          id?: string
          lesson_id?: string
          page?: number
          user_id?: string
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "pdf_annotations_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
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
          province: string | null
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
          province?: string | null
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
          province?: string | null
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
          {
            foreignKeyName: "profiles_province_fkey"
            columns: ["province"]
            isOneToOne: false
            referencedRelation: "provinces"
            referencedColumns: ["name_th"]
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
      provinces: {
        Row: {
          name_th: string
          region: string
        }
        Insert: {
          name_th: string
          region: string
        }
        Update: {
          name_th?: string
          region?: string
        }
        Relationships: []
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
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      question_categories: {
        Row: {
          course_id: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_categories_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          answer_key: Json
          category_id: string | null
          content: Json
          course_id: string
          created_at: string
          created_by: string | null
          difficulty: string
          explanation: string
          id: string
          is_active: boolean
          is_demo: boolean
          kind: string
          outcome_id: string | null
          partial_credit: boolean
          points: number
          prompt: string
          revision: number
          updated_at: string
        }
        Insert: {
          answer_key: Json
          category_id?: string | null
          content?: Json
          course_id: string
          created_at?: string
          created_by?: string | null
          difficulty?: string
          explanation?: string
          id?: string
          is_active?: boolean
          is_demo?: boolean
          kind: string
          outcome_id?: string | null
          partial_credit?: boolean
          points?: number
          prompt: string
          revision?: number
          updated_at?: string
        }
        Update: {
          answer_key?: Json
          category_id?: string | null
          content?: Json
          course_id?: string
          created_at?: string
          created_by?: string | null
          difficulty?: string
          explanation?: string
          id?: string
          is_active?: boolean
          is_demo?: boolean
          kind?: string
          outcome_id?: string | null
          partial_credit?: boolean
          points?: number
          prompt?: string
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "question_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "learning_outcomes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_attempts: {
        Row: {
          answers: Json
          attempt_no: number
          deadline_at: string
          graded: Json | null
          id: string
          last_saved_at: string | null
          max_score: number
          quiz_id: string
          score: number | null
          snapshot: Json
          started_at: string
          status: string
          submitted_at: string | null
          user_id: string
          version_id: string
        }
        Insert: {
          answers?: Json
          attempt_no: number
          deadline_at: string
          graded?: Json | null
          id?: string
          last_saved_at?: string | null
          max_score: number
          quiz_id: string
          score?: number | null
          snapshot: Json
          started_at?: string
          status?: string
          submitted_at?: string | null
          user_id: string
          version_id: string
        }
        Update: {
          answers?: Json
          attempt_no?: number
          deadline_at?: string
          graded?: Json | null
          id?: string
          last_saved_at?: string | null
          max_score?: number
          quiz_id?: string
          score?: number | null
          snapshot?: Json
          started_at?: string
          status?: string
          submitted_at?: string | null
          user_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_attempts_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "quiz_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_versions: {
        Row: {
          blueprint: Json
          created_at: string
          created_by: string | null
          id: string
          quiz_id: string
          total_questions: number
          version: number
        }
        Insert: {
          blueprint: Json
          created_at?: string
          created_by?: string | null
          id?: string
          quiz_id: string
          total_questions: number
          version: number
        }
        Update: {
          blueprint?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          quiz_id?: string
          total_questions?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "quiz_versions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quizzes: {
        Row: {
          closes_at: string | null
          course_id: string
          created_at: string
          created_by: string | null
          current_version: number | null
          description: string
          id: string
          is_demo: boolean
          key_release: string
          max_attempts: number
          opens_at: string | null
          released_at: string | null
          score_release: string
          shuffle_choices: boolean
          shuffle_questions: boolean
          status: string
          time_limit_minutes: number
          title: string
          updated_at: string
        }
        Insert: {
          closes_at?: string | null
          course_id: string
          created_at?: string
          created_by?: string | null
          current_version?: number | null
          description?: string
          id?: string
          is_demo?: boolean
          key_release?: string
          max_attempts?: number
          opens_at?: string | null
          released_at?: string | null
          score_release?: string
          shuffle_choices?: boolean
          shuffle_questions?: boolean
          status?: string
          time_limit_minutes?: number
          title: string
          updated_at?: string
        }
        Update: {
          closes_at?: string | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          current_version?: number | null
          description?: string
          id?: string
          is_demo?: boolean
          key_release?: string
          max_attempts?: number
          opens_at?: string | null
          released_at?: string | null
          score_release?: string
          shuffle_choices?: boolean
          shuffle_questions?: boolean
          status?: string
          time_limit_minutes?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quizzes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_counters: {
        Row: {
          fiscal_year: number
          last: number
          series: string
        }
        Insert: {
          fiscal_year: number
          last?: number
          series: string
        }
        Update: {
          fiscal_year?: number
          last?: number
          series?: string
        }
        Relationships: []
      }
      receipts: {
        Row: {
          amount_before_vat: number
          buyer: Json
          channel: string | null
          discount: number
          fiscal_year: number
          id: string
          is_demo: boolean
          issued_at: string
          lines: Json
          order_id: string
          receipt_no: string
          seller: Json
          seq: number
          series: string
          subtotal: number
          total: number
          vat_amount: number
          vat_rate: number
        }
        Insert: {
          amount_before_vat: number
          buyer: Json
          channel?: string | null
          discount: number
          fiscal_year: number
          id?: string
          is_demo?: boolean
          issued_at?: string
          lines: Json
          order_id: string
          receipt_no: string
          seller: Json
          seq: number
          series: string
          subtotal: number
          total: number
          vat_amount: number
          vat_rate: number
        }
        Update: {
          amount_before_vat?: number
          buyer?: Json
          channel?: string | null
          discount?: number
          fiscal_year?: number
          id?: string
          is_demo?: boolean
          issued_at?: string
          lines?: Json
          order_id?: string
          receipt_no?: string
          seller?: Json
          seq?: number
          series?: string
          subtotal?: number
          total?: number
          vat_amount?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      reconciliation_runs: {
        Row: {
          created_at: string
          created_by: string
          difference: number
          environment: string
          gateway: string
          id: string
          ledger_count: number
          ledger_fee: number
          ledger_total: number
          note: string | null
          settle_date: string
          statement_count: number
          statement_fee: number
          statement_total: number
          status: string
        }
        Insert: {
          created_at?: string
          created_by: string
          difference: number
          environment: string
          gateway: string
          id?: string
          ledger_count: number
          ledger_fee: number
          ledger_total: number
          note?: string | null
          settle_date: string
          statement_count: number
          statement_fee?: number
          statement_total: number
          status: string
        }
        Update: {
          created_at?: string
          created_by?: string
          difference?: number
          environment?: string
          gateway?: string
          id?: string
          ledger_count?: number
          ledger_fee?: number
          ledger_total?: number
          note?: string | null
          settle_date?: string
          statement_count?: number
          statement_fee?: number
          statement_total?: number
          status?: string
        }
        Relationships: []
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
          order_item_id: string | null
          refund_request_id: string | null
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
          order_item_id?: string | null
          refund_request_id?: string | null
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
          order_item_id?: string | null
          refund_request_id?: string | null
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
            foreignKeyName: "refund_jobs_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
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
      refund_requests: {
        Row: {
          amount: number
          created_at: string
          id: string
          order_id: string
          order_item_id: string
          policy: Json
          reason: string
          refund_job_id: string | null
          review_note: string | null
          reviewer_id: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          order_id: string
          order_item_id: string
          policy: Json
          reason: string
          refund_job_id?: string | null
          review_note?: string | null
          reviewer_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          order_id?: string
          order_item_id?: string
          policy?: Json
          reason?: string
          refund_job_id?: string | null
          review_note?: string | null
          reviewer_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "refund_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_refund_job_id_fkey"
            columns: ["refund_job_id"]
            isOneToOne: false
            referencedRelation: "refund_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      report_runs: {
        Row: {
          data: Json | null
          error: string | null
          finished_at: string | null
          formats: string[]
          id: string
          owner_id: string
          params: Json
          report_type: string
          row_count: number | null
          schedule_id: string | null
          started_at: string
          status: string
        }
        Insert: {
          data?: Json | null
          error?: string | null
          finished_at?: string | null
          formats?: string[]
          id?: string
          owner_id: string
          params: Json
          report_type: string
          row_count?: number | null
          schedule_id?: string | null
          started_at?: string
          status?: string
        }
        Update: {
          data?: Json | null
          error?: string | null
          finished_at?: string | null
          formats?: string[]
          id?: string
          owner_id?: string
          params?: Json
          report_type?: string
          row_count?: number | null
          schedule_id?: string | null
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_runs_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "report_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      report_schedules: {
        Row: {
          active: boolean
          cadence: string
          created_aal: string
          created_at: string
          formats: string[]
          hour_local: number
          id: string
          name: string
          next_run_at: string
          owner_id: string
          params: Json
          report_type: string
        }
        Insert: {
          active?: boolean
          cadence: string
          created_aal?: string
          created_at?: string
          formats?: string[]
          hour_local?: number
          id?: string
          name: string
          next_run_at: string
          owner_id?: string
          params?: Json
          report_type: string
        }
        Update: {
          active?: boolean
          cadence?: string
          created_aal?: string
          created_at?: string
          formats?: string[]
          hour_local?: number
          id?: string
          name?: string
          next_run_at?: string
          owner_id?: string
          params?: Json
          report_type?: string
        }
        Relationships: []
      }
      restore_drills: {
        Row: {
          backup_job_id: string | null
          created_at: string
          environment: string
          evidence_paths: string[]
          finished_at: string
          id: string
          incident_at: string
          performed_by: string
          result: string
          rpo_minutes: number | null
          rto_minutes: number | null
          started_at: string
          target: string
          verification: string
        }
        Insert: {
          backup_job_id?: string | null
          created_at?: string
          environment: string
          evidence_paths?: string[]
          finished_at: string
          id?: string
          incident_at: string
          performed_by?: string
          result: string
          rpo_minutes?: number | null
          rto_minutes?: number | null
          started_at: string
          target: string
          verification: string
        }
        Update: {
          backup_job_id?: string | null
          created_at?: string
          environment?: string
          evidence_paths?: string[]
          finished_at?: string
          id?: string
          incident_at?: string
          performed_by?: string
          result?: string
          rpo_minutes?: number | null
          rto_minutes?: number | null
          started_at?: string
          target?: string
          verification?: string
        }
        Relationships: [
          {
            foreignKeyName: "restore_drills_backup_job_id_fkey"
            columns: ["backup_job_id"]
            isOneToOne: false
            referencedRelation: "backup_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      revenue_allocation_rules: {
        Row: {
          course_id: string
          faculty_pct: number
          note: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          course_id: string
          faculty_pct: number
          note?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          course_id?: string
          faculty_pct?: number
          note?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "revenue_allocation_rules_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: true
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      run_enrollments: {
        Row: {
          access_expires_at: string | null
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
          access_expires_at?: string | null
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
          access_expires_at?: string | null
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
      scorm_attempts: {
        Row: {
          cmi: Json
          commits: number
          completion_status: string | null
          id: string
          lesson_id: string
          lesson_status: string | null
          location: string | null
          package_id: string
          score_raw: number | null
          score_scaled: number | null
          success_status: string | null
          suspend_data: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          cmi?: Json
          commits?: number
          completion_status?: string | null
          id?: string
          lesson_id: string
          lesson_status?: string | null
          location?: string | null
          package_id: string
          score_raw?: number | null
          score_scaled?: number | null
          success_status?: string | null
          suspend_data?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cmi?: Json
          commits?: number
          completion_status?: string | null
          id?: string
          lesson_id?: string
          lesson_status?: string | null
          location?: string | null
          package_id?: string
          score_raw?: number | null
          score_scaled?: number | null
          success_status?: string | null
          suspend_data?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scorm_attempts_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scorm_attempts_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "scorm_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      scorm_packages: {
        Row: {
          asset_id: string
          course_id: string
          created_at: string
          file_count: number
          id: string
          launch_path: string
          title: string
          version: string
        }
        Insert: {
          asset_id: string
          course_id: string
          created_at?: string
          file_count: number
          id?: string
          launch_path: string
          title: string
          version: string
        }
        Update: {
          asset_id?: string
          course_id?: string
          created_at?: string
          file_count?: number
          id?: string
          launch_path?: string
          title?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "scorm_packages_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: true
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scorm_packages_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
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
      system_logs: {
        Row: {
          agent_id: string | null
          created_at: string
          dedupe_key: string | null
          detail: Json
          id: number
          level: string
          message: string
          source: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          detail?: Json
          id?: never
          level: string
          message: string
          source: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          detail?: Json
          id?: never
          level?: string
          message?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "system_logs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ops_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      tor_items: {
        Row: {
          blocker: string | null
          code: string
          evidence: string | null
          implementation: string | null
          requirement: string | null
          section: string
          sort_order: number
          status: string
          test_ref: string | null
          title: string | null
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          blocker?: string | null
          code: string
          evidence?: string | null
          implementation?: string | null
          requirement?: string | null
          section: string
          sort_order: number
          status?: string
          test_ref?: string | null
          title?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          blocker?: string | null
          code?: string
          evidence?: string | null
          implementation?: string | null
          requirement?: string | null
          section?: string
          sort_order?: number
          status?: string
          test_ref?: string | null
          title?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      training_attendees: {
        Row: {
          attended: boolean | null
          created_at: string
          email: string | null
          eval_comment: string | null
          eval_score: number | null
          full_name: string
          id: string
          quiz_max: number | null
          quiz_score: number | null
          session_id: string
          user_id: string | null
        }
        Insert: {
          attended?: boolean | null
          created_at?: string
          email?: string | null
          eval_comment?: string | null
          eval_score?: number | null
          full_name: string
          id?: string
          quiz_max?: number | null
          quiz_score?: number | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          attended?: boolean | null
          created_at?: string
          email?: string | null
          eval_comment?: string | null
          eval_score?: number | null
          full_name?: string
          id?: string
          quiz_max?: number | null
          quiz_score?: number | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_attendees_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "training_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      training_sessions: {
        Row: {
          audience: string
          created_at: string
          created_by: string | null
          ends_at: string
          evidence_note: string | null
          id: string
          is_demo: boolean
          location: string | null
          meeting_url: string | null
          mode: string
          quiz_url: string | null
          starts_at: string
          status: string
          title: string
          trainer: string
        }
        Insert: {
          audience: string
          created_at?: string
          created_by?: string | null
          ends_at: string
          evidence_note?: string | null
          id?: string
          is_demo?: boolean
          location?: string | null
          meeting_url?: string | null
          mode: string
          quiz_url?: string | null
          starts_at: string
          status?: string
          title: string
          trainer: string
        }
        Update: {
          audience?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string
          evidence_note?: string | null
          id?: string
          is_demo?: boolean
          location?: string | null
          meeting_url?: string | null
          mode?: string
          quiz_url?: string | null
          starts_at?: string
          status?: string
          title?: string
          trainer?: string
        }
        Relationships: []
      }
      training_videos: {
        Row: {
          audience: string
          created_at: string
          created_by: string | null
          duration_seconds: number
          id: string
          session_id: string | null
          title: string
          topic: string
          url: string
        }
        Insert: {
          audience: string
          created_at?: string
          created_by?: string | null
          duration_seconds: number
          id?: string
          session_id?: string | null
          title: string
          topic: string
          url: string
        }
        Update: {
          audience?: string
          created_at?: string
          created_by?: string | null
          duration_seconds?: number
          id?: string
          session_id?: string | null
          title?: string
          topic?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_videos_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "training_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      transcode_jobs: {
        Row: {
          asset_id: string
          attempts: number
          created_at: string
          external_id: string | null
          id: string
          last_error: string | null
          provider: string | null
          status: string
          updated_at: string
        }
        Insert: {
          asset_id: string
          attempts?: number
          created_at?: string
          external_id?: string | null
          id?: string
          last_error?: string | null
          provider?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          asset_id?: string
          attempts?: number
          created_at?: string
          external_id?: string | null
          id?: string
          last_error?: string | null
          provider?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transcode_jobs_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: true
            referencedRelation: "media_assets"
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
      video_bookmarks: {
        Row: {
          created_at: string
          id: string
          label: string
          lesson_id: string
          t_seconds: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          label?: string
          lesson_id: string
          t_seconds: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          lesson_id?: string
          t_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_bookmarks_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      video_lesson_progress: {
        Row: {
          duration_seconds: number
          lesson_id: string
          position_seconds: number
          updated_at: string
          user_id: string
          watched_ranges: unknown
        }
        Insert: {
          duration_seconds?: number
          lesson_id: string
          position_seconds?: number
          updated_at?: string
          user_id: string
          watched_ranges?: unknown
        }
        Update: {
          duration_seconds?: number
          lesson_id?: string
          position_seconds?: number
          updated_at?: string
          user_id?: string
          watched_ranges?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "video_lesson_progress_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_lesson_progress_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      xapi_statements: {
        Row: {
          attempts: number
          created_at: string
          id: string
          last_error: string | null
          lesson_id: string | null
          lrs_endpoint: string | null
          sent_at: string | null
          statement: Json
          status: string
          user_id: string
          verb: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          last_error?: string | null
          lesson_id?: string | null
          lrs_endpoint?: string | null
          sent_at?: string | null
          statement: Json
          status?: string
          user_id: string
          verb: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          last_error?: string | null
          lesson_id?: string | null
          lrs_endpoint?: string | null
          sent_at?: string | null
          statement?: Json
          status?: string
          user_id?: string
          verb?: string
        }
        Relationships: [
          {
            foreignKeyName: "xapi_statements_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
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
      after_quiet_hours: {
        Args: { _at: string; _uid: string }
        Returns: string
      }
      ai_course_questions: {
        Args: { _course: string; _days: number }
        Returns: {
          content: string
          created_at: string
          refused: boolean
        }[]
      }
      ai_decide_draft: {
        Args: { _approve: boolean; _draft: string; _note: string }
        Returns: string
      }
      ai_gate: { Args: { _course: string }; Returns: Json }
      ai_match: {
        Args: { _course: string; _embedding: string; _k?: number }
        Returns: {
          chunk_id: string
          content: string
          lesson_id: string
          lesson_title: string
          page: number
          similarity: number
          source_id: string
          source_title: string
        }[]
      }
      ai_purge_expired: { Args: never; Returns: number }
      ai_usage_summary: { Args: { _course: string }; Returns: Json }
      announcement_recipients: { Args: { _a: string }; Returns: string[] }
      assignment_course: { Args: { _a: string }; Returns: string }
      attempt_state: { Args: { _attempt: string }; Returns: Json }
      audit_safe_data: { Args: { v: Json }; Returns: Json }
      blueprint_pick: {
        Args: { _blueprint: Json; _course: string }
        Returns: string[]
      }
      build_report: { Args: { _params: Json; _type: string }; Returns: Json }
      can_access_assignment_file: {
        Args: { _path: string; _uid: string }
        Returns: boolean
      }
      can_chat_write: {
        Args: { _room: string; _uid: string }
        Returns: boolean
      }
      can_manage_announcement: {
        Args: {
          _audience: string
          _course: string
          _faculty: string
          _run: string
          _uid: string
        }
        Returns: boolean
      }
      can_post_course: {
        Args: { _course: string; _uid: string }
        Returns: boolean
      }
      can_read_media_path: {
        Args: { _path: string; _uid: string }
        Returns: boolean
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
      can_take_course: {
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
      can_view_lesson: {
        Args: { _lesson: string; _uid: string }
        Returns: boolean
      }
      can_view_run_analytics: {
        Args: { _run: string; _uid: string }
        Returns: boolean
      }
      cancel_order: { Args: { _order: string }; Returns: undefined }
      capture_test_signins: { Args: never; Returns: number }
      catalog_course_cover_alt: {
        Args: never
        Returns: {
          id: string
          thumbnail_alt: string
        }[]
      }
      catalog_course_cover_focus: {
        Args: never
        Returns: {
          id: string
          thumbnail_focus: string
        }[]
      }
      catalog_course_thumbnails: {
        Args: never
        Returns: {
          id: string
          thumbnail_url: string
        }[]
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
      cert_can_manage: {
        Args: { _faculty: string; _uid: string }
        Returns: boolean
      }
      cert_course_pass: {
        Args: { _course: string; _uid: string }
        Returns: string
      }
      cert_create: {
        Args: {
          _actor: string
          _kind: string
          _ref: string
          _replaces: string
          _user: string
        }
        Returns: string
      }
      cert_pick_template: {
        Args: {
          _course: string
          _faculty: string
          _kind: string
          _program: string
        }
        Returns: string
      }
      cert_program_pass: {
        Args: { _program: string; _uid: string }
        Returns: boolean
      }
      cert_public_name: {
        Args: { _mode: string; _name: string }
        Returns: string
      }
      chat_create_room: {
        Args: { _course: string; _members: string[]; _name: string }
        Returns: string
      }
      chat_open_direct: {
        Args: { _course: string; _other: string }
        Returns: string
      }
      chat_room_people: {
        Args: { _room: string }
        Returns: {
          email: string
          full_name: string
          user_id: string
        }[]
      }
      chat_set_member: {
        Args: { _add: boolean; _room: string; _user: string }
        Returns: undefined
      }
      cohort_analysis: {
        Args: { _faculty: string; _from: string; _to: string }
        Returns: Json
      }
      complete_lesson: {
        Args: { _lesson: string; _source?: string }
        Returns: undefined
      }
      compute_pricing: {
        Args: { _channel: string; _coupon: string; _items: Json; _uid: string }
        Returns: Json
      }
      course_access_active: {
        Args: { _course: string; _uid: string }
        Returns: boolean
      }
      course_faculty: { Args: { _course: string }; Returns: string }
      course_outline: {
        Args: { _course: string }
        Returns: {
          block: string
          chapter: string
          completed: boolean
          lesson_id: string
          lesson_kind: string
          lesson_status: string
          lock_reason: string
          origin: string
          prereq: string
          release_time: string
          sort_order: number
          t_en: string
          t_th: string
        }[]
      }
      course_progress_pct: {
        Args: { _course: string; _uid: string }
        Returns: number
      }
      create_order: {
        Args: {
          _buyer: Json
          _channel: string
          _coupon: string
          _run_ids: string[]
        }
        Returns: Json
      }
      deliver_announcement: { Args: { _a: string }; Returns: number }
      deliver_due_announcements: { Args: never; Returns: number }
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
      exec_dashboard: {
        Args: { _faculty: string; _from: string; _to: string }
        Returns: Json
      }
      exec_scope_ok: { Args: { _faculty: string }; Returns: boolean }
      execute_report_run: { Args: { _run: string }; Returns: undefined }
      expire_orders: { Args: never; Returns: number }
      expire_reservations: { Args: { _run: string }; Returns: undefined }
      finalize_attempt: {
        Args: { _attempt: string; _auto: boolean }
        Returns: undefined
      }
      finalize_expired_quiz: { Args: { _quiz: string }; Returns: number }
      forum_moderate: {
        Args: { _action: string; _post: string; _thread: string }
        Returns: undefined
      }
      gb_apply_scores: {
        Args: { _dry: boolean; _rows: Json; _run: string }
        Returns: Json
      }
      gb_can_read: { Args: { _run: string; _uid: string }; Returns: boolean }
      gb_compute: { Args: { _run: string }; Returns: Json }
      gb_decide_change: {
        Args: { _approve: boolean; _id: string; _note: string }
        Returns: undefined
      }
      gb_delete_component: { Args: { _id: string }; Returns: undefined }
      gb_editable: {
        Args: { _run: string }
        Returns: {
          appeal_days: number
          certified_at: string | null
          certified_by: string | null
          curve_cutoffs: Json
          curve_min_n: number
          cutoffs: Json
          mode: string
          published_at: string | null
          published_by: string | null
          return_reason: string | null
          run_id: string
          scale_type: string
          stats: Json | null
          status: string
          su_pass: number
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "gradebooks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      gb_ensure: {
        Args: { _run: string }
        Returns: {
          appeal_days: number
          certified_at: string | null
          certified_by: string | null
          curve_cutoffs: Json
          curve_min_n: number
          cutoffs: Json
          mode: string
          published_at: string | null
          published_by: string | null
          return_reason: string | null
          run_id: string
          scale_type: string
          stats: Json | null
          status: string
          su_pass: number
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "gradebooks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      gb_export: {
        Args: { _kind: string; _run: string; _target: string }
        Returns: Json
      }
      gb_finish_job: {
        Args: { _errors: Json; _job: string; _ok: number; _status: string }
        Returns: undefined
      }
      gb_import_scores: {
        Args: { _file: string; _rows: Json; _run: string }
        Returns: Json
      }
      gb_is_certifier: {
        Args: { _run: string; _uid: string }
        Returns: boolean
      }
      gb_is_staff: { Args: { _run: string; _uid: string }; Returns: boolean }
      gb_letter: { Args: { _cut: Json; _value: number }; Returns: string }
      gb_preview: { Args: { _run: string }; Returns: Json }
      gb_request_change: {
        Args: {
          _appeal: string
          _letter: string
          _reason: string
          _run: string
          _total: number
          _user: string
        }
        Returns: string
      }
      gb_required_users: { Args: { _run: string }; Returns: string[] }
      gb_review_appeal: {
        Args: { _action: string; _id: string; _note: string }
        Returns: string
      }
      gb_save_component: {
        Args: {
          _id: string
          _max: number
          _name: string
          _run: string
          _sort: number
          _source: string
          _source_id: string
          _weight: number
        }
        Returns: string
      }
      gb_save_settings: {
        Args: {
          _appeal_days: number
          _curve: Json
          _curve_min_n: number
          _cutoffs: Json
          _mode: string
          _run: string
          _scale: string
          _su_pass: number
        }
        Returns: undefined
      }
      gb_set_scores: { Args: { _rows: Json; _run: string }; Returns: Json }
      gb_submit_appeal: {
        Args: { _evidence: Json; _reason: string; _run: string }
        Returns: string
      }
      gb_sync_sources: { Args: { _run: string }; Returns: number }
      gb_transition: {
        Args: { _action: string; _reason: string; _run: string }
        Returns: string
      }
      gb_valid_cutoffs: { Args: { _cut: Json }; Returns: boolean }
      grade_question: { Args: { a: Json; q: Json }; Returns: number }
      grade_submission: {
        Args: { _feedback: string; _scores: Json; _submission: string }
        Returns: number
      }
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
      inactive_learners: {
        Args: { _days?: number; _run: string }
        Returns: {
          days_inactive: number
          email: string
          full_name: string
          last_activity: string
          never_active: boolean
          user_id: string
        }[]
      }
      is_admin: { Args: { _uid: string }; Returns: boolean }
      is_chat_member: {
        Args: { _room: string; _uid: string }
        Returns: boolean
      }
      is_faculty_admin: {
        Args: { _faculty: string; _uid: string }
        Returns: boolean
      }
      is_observer_only: { Args: { _uid: string }; Returns: boolean }
      issue_certificate: {
        Args: { _kind: string; _ref: string; _user: string }
        Returns: Json
      }
      issue_receipt: { Args: { _order: string }; Returns: string }
      item_analysis: { Args: { _quiz: string }; Returns: Json }
      kpi: {
        Args: {
          _den: number
          _formula: string
          _num: number
          _period: string
          _value: number
        }
        Returns: Json
      }
      learning_heartbeat: {
        Args: {
          _active: boolean
          _lesson: string
          _session: string
          _visible: boolean
        }
        Returns: Json
      }
      leave_enrollment: {
        Args: {
          _e: string
          _reason: string
          _status: Database["public"]["Enums"]["enrollment_status"]
        }
        Returns: undefined
      }
      ledger_add: {
        Args: {
          _account: string
          _channel: string
          _course: string
          _credit: number
          _debit: number
          _demo: boolean
          _faculty: string
          _gateway: string
          _group: string
          _item: string
          _memo: string
          _order: string
          _payment: string
          _refund: string
          _run: string
          _type: string
        }
        Returns: undefined
      }
      ledger_assert_balanced: { Args: { _group: string }; Returns: undefined }
      lesson_course: { Args: { _lesson: string }; Returns: string }
      lesson_lock_reason: {
        Args: { _lesson: string; _uid: string }
        Returns: string
      }
      log_attempt_event: {
        Args: {
          _attempt: string
          _client_at: string
          _detail: string
          _kind: string
        }
        Returns: undefined
      }
      my_certificate_eligibility: { Args: never; Returns: Json }
      my_course_access: { Args: { _course: string }; Returns: Json }
      my_enrollments: { Args: never; Returns: Json[] }
      my_quiz_attempts: { Args: { _quiz: string }; Returns: Json }
      next_report_time: {
        Args: { _after: string; _cadence: string; _hour: number }
        Returns: string
      }
      notify_users: {
        Args: { _en: string; _request: string; _th: string; _users: string[] }
        Returns: undefined
      }
      notify_with_prefs: {
        Args: {
          _category: string
          _en: string
          _ref: string
          _th: string
          _users: string[]
        }
        Returns: number
      }
      offline_lesson_package: { Args: { _lesson: string }; Returns: Json }
      offline_lessons: {
        Args: { _course: string }
        Returns: {
          kind: string
          lesson_id: string
          size_bytes: number
          title: string
        }[]
      }
      ops_evaluate: { Args: never; Returns: number }
      ops_ingest: { Args: { _agent: string; _p: Json }; Returns: Json }
      ops_purge: { Args: never; Returns: number }
      order_owner: { Args: { _order: string }; Returns: string }
      order_payment_confirm: {
        Args: {
          _amount: number
          _channel: string
          _currency: string
          _environment: string
          _event_id: string
          _event_type: string
          _fee: number
          _gateway: string
          _gateway_ref: string
          _order_no: string
          _raw: Json
        }
        Returns: Json
      }
      order_refund_result: {
        Args: {
          _amount: number
          _error: string
          _event_id: string
          _gateway: string
          _gateway_ref: string
          _job: string
          _status: string
        }
        Returns: Json
      }
      order_staff_visible: {
        Args: { _order: string; _uid: string }
        Returns: boolean
      }
      path_faculty: { Args: { _path: string }; Returns: string }
      payment_confirm: {
        Args: { _amount: number; _gateway_ref: string; _reservation: string }
        Returns: string
      }
      post_announcement: {
        Args: {
          _audience: string
          _body: string
          _course: string
          _faculty: string
          _publish_at: string
          _role: string
          _run: string
          _title: string
        }
        Returns: string
      }
      pref_on: {
        Args: { _category: string; _channel: string; _uid: string }
        Returns: boolean
      }
      preview_order: {
        Args: { _channel: string; _coupon: string; _run_ids: string[] }
        Returns: Json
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
      public_collection: { Args: { _slug: string }; Returns: Json }
      publish_quiz_version: {
        Args: { _blueprint: Json; _quiz: string }
        Returns: number
      }
      quiz_course: { Args: { _quiz: string }; Returns: string }
      quiz_released: {
        Args: {
          _what: string
          qz: Database["public"]["Tables"]["quizzes"]["Row"]
        }
        Returns: boolean
      }
      quiz_results: { Args: { _quiz: string }; Returns: Json }
      reconcile_day: {
        Args: {
          _date: string
          _environment: string
          _gateway: string
          _note: string
          _statement_count: number
          _statement_fee: number
          _statement_total: number
        }
        Returns: Json
      }
      record_learning_events: { Args: { _events: Json }; Returns: Json }
      record_restore_drill: {
        Args: {
          _backup: string
          _env: string
          _evidence: string[]
          _finished: string
          _incident: string
          _result: string
          _started: string
          _target: string
          _verification: string
        }
        Returns: string
      }
      refund_quote: { Args: { _item: string }; Returns: Json }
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
      reissue_certificate: {
        Args: { _id: string; _reason: string }
        Returns: string
      }
      request_refund: {
        Args: { _item: string; _reason: string }
        Returns: string
      }
      request_transition: {
        Args: { _action: string; _comment?: string; _id: string }
        Returns: Database["public"]["Enums"]["request_status"]
      }
      revenue_report: {
        Args: {
          _faculty?: string
          _from: string
          _grain: string
          _include_demo?: boolean
          _to: string
        }
        Returns: Json
      }
      review_refund: {
        Args: { _approve: boolean; _note: string; _request: string }
        Returns: Json
      }
      revoke_certificate: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      run_course: { Args: { _run: string }; Returns: string }
      run_due_reports: { Args: never; Returns: number }
      run_effective_price: { Args: { _run: string }; Returns: number }
      run_notification_tick: { Args: never; Returns: number }
      run_report_now: {
        Args: { _formats: string[]; _params: Json; _type: string }
        Returns: string
      }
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
      save_answers: {
        Args: { _answers: Json; _attempt: string; _final?: boolean }
        Returns: Json
      }
      save_report_schedule: {
        Args: {
          _cadence: string
          _formats: string[]
          _hour: number
          _name: string
          _params: Json
          _type: string
        }
        Returns: string
      }
      save_video_progress: {
        Args: {
          _duration: number
          _lesson: string
          _position: number
          _ranges: Json
        }
        Returns: Json
      }
      scorm_commit: { Args: { _cmi: Json; _lesson: string }; Returns: Json }
      scorm_get_attempt: { Args: { _lesson: string }; Returns: Json }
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
      start_attempt: { Args: { _quiz: string }; Returns: string }
      submit_assignment: {
        Args: { _assignment: string; _body: string; _files: Json }
        Returns: string
      }
      sync_learner_role: {
        Args: { _course: string; _user: string }
        Returns: undefined
      }
      teacher_dashboard: { Args: { _run: string }; Returns: Json }
      transcode_record: {
        Args: {
          _actor: string
          _error: string
          _external: string
          _job: string
          _provider: string
          _status: string
          _stream: string
        }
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
      verify_certificate: { Args: { _code: string }; Returns: Json }
      video_progress_state: { Args: { _lesson: string }; Returns: Json }
      withdraw_enrollment: {
        Args: { _reason?: string; _run: string }
        Returns: Json
      }
      xapi_record: {
        Args: { _lesson: string; _result: Json; _verb: string }
        Returns: string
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
