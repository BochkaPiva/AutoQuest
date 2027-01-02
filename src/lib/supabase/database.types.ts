export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "profiles": {
                  Row: {
                    "display_name": string | null,"home_city": string | null,"id": string,"legacy_nickname": string | null,"nickname": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "display_name"?: string | null,"home_city"?: string | null,"id": string,"legacy_nickname"?: string | null,"nickname"?: string | null
                  }
                  Update: {
                    "display_name"?: string | null,"home_city"?: string | null,"id"?: string,"legacy_nickname"?: string | null,"nickname"?: string | null
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_managed_city":
{ Args: { "name": string,"slug": string,"time_zone": string }; Returns: string
                           },
"allow_auth_request":
{ Args: { "p_key": string,"p_scope": string }; Returns: boolean
                           },
"answer_game_guest":
{ Args: { "accept": boolean,"game": string,"team": string }; Returns: undefined
                           },
"answer_team_invite":
{ Args: { "accept_invite": boolean,"invite_id": string }; Returns: undefined
                           },
"answer_team_join":
{ Args: { "accept": boolean,"request": string }; Returns: string
                           },
"apply_game_stage_relief":
{ Args: { "action": string,"game": string,"reason": string,"request_id": string,"stage": number,"team"?: string,"value": number,"version": number }; Returns: string
                           },
"apply_to_team":
{ Args: { "team": string }; Returns: string
                           },
"can_send_command_notice_job":
{ Args: { "p_id": string,"p_lease": string }; Returns: boolean
                           },
"can_send_game_push":
{ Args: { "device": string,"endpoint": string,"job": number,"lease": string }; Returns: boolean
                           },
"can_send_telegram_notice":
{ Args: { "job": number,"lease": string }; Returns: boolean
                           },
"change_city_access":
{ Args: { "action": string,"city"?: string,"game"?: string,"invite"?: string,"nickname"?: string }; Returns: string
                           },
"change_location":
{ Args: { "action": string,"expected_revision": number,"location_id": string,"payload": Json }; Returns: Json
                           },
"change_platform_moderation":
{ Args: { "action": string,"reason": string,"request_id": string,"target": string }; Returns: string
                           },
"city_admin_workspace":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"city_game_review":
{ Args: { "city": string,"item"?: string,"page_offset"?: number,"reviewed"?: boolean }; Returns: Json
                           },
"city_role_history":
{ Args: { "city": string }; Returns: Json
                           },
"claim_command_notice_jobs":
{ Args: { "p_channel": string,"p_size"?: number }; Returns: Json
                           },
"claim_game_push_jobs":
{ Args: { "batch_size": number }; Returns: Json
                           },
"claim_telegram_notice_jobs":
{ Args: { "batch_size"?: number }; Returns: {
              "chat": string,"game": string,"job": string,"kind": string,"lease": string,"message": string
            }[]
                           },
"clear_player_notifications":
{ Args: { "invites": (string)[],"receipts": (string)[] }; Returns: undefined
                           },
"command_catalog":
{ Args: { "city"?: string,"item"?: string,"kind"?: string,"page_offset"?: number,"page_size"?: number,"search"?: string,"section": string,"since"?: string,"state"?: string,"until_date"?: string }; Returns: Json
                           },
"command_change_role":
{ Args: { "city"?: string,"games"?: number,"nickname": string,"request_id": string,"role_name": string,"term_until"?: string }; Returns: string
                           },
"command_city_summary":
{ Args: { "city": string }; Returns: Json
                           },
"command_item":
{ Args: { "item": string,"section": string }; Returns: Json
                           },
"command_journal":
{ Args: { "city"?: string,"item"?: string,"kind"?: string,"page_offset"?: number,"page_size"?: number,"search"?: string,"since"?: string,"until_date"?: string }; Returns: Json
                           },
"command_launches":
{ Args: { "city"?: string }; Returns: Json
                           },
"command_notice_workspace":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"complete_player_profile":
{ Args: { "p_acceptances": Json,"p_city": string,"p_name": string,"p_nickname": string }; Returns: undefined
                           },
"confirm_game_results":
{ Args: { "expected_version": number,"game": string }; Returns: string
                           },
"create_team":
{ Args: { "team_name": string }; Returns: undefined
                           },
"crew_showcase":
{ Args: { "team"?: string }; Returns: Json
                           },
"detach_game_push_device":
{ Args: { "device": string }; Returns: undefined
                           },
"dispatch_game_notice":
{ Args: { "game": string,"kind": string,"message": string,"request_id": string,"stage"?: number,"team"?: string,"telegram"?: boolean,"version": number }; Returns: string
                           },
"edit_game_roster":
{ Args: { "game": string,"guests": (string)[],"members": (string)[] }; Returns: undefined
                           },
"edit_player_card":
{ Args: { "p_avatar": string,"p_avatar_mode": string,"p_city": string,"p_handle": string,"p_name": string,"p_show_name": boolean }; Returns: undefined
                           },
"entry_documents":
{ Args: { "p_kind"?: string }; Returns: Json
                           },
"finish_command_notice_job":
{ Args: { "p_delay"?: number,"p_id": string,"p_lease": string,"p_status": string }; Returns: undefined
                           },
"finish_game_push_job":
{ Args: { "device": string,"endpoint": string,"job": number,"lease": string,"outcome": string }; Returns: undefined
                           },
"finish_telegram_city_welcome":
{ Args: { "p_city": string,"p_player": string }; Returns: undefined
                           },
"finish_telegram_notice_job":
{ Args: { "job": number,"lease": string,"outcome": string,"retry_delay"?: number }; Returns: boolean
                           },
"finish_telegram_onboarding":
{ Args: { "p_city"?: string,"p_club": boolean,"p_player": string }; Returns: undefined
                           },
"finish_telegram_start":
{ Args: { "p_chat": number,"p_intro": boolean,"p_update": number }; Returns: undefined
                           },
"game_announcement_details":
{ Args: { "game": string }; Returns: Json
                           },
"game_audit_page":
{ Args: { "before_at"?: string,"before_id"?: number,"category"?: string,"game": string,"team"?: string }; Returns: Json
                           },
"game_builder_check":
{ Args: { "draft": string,"expected_version": number,"payload": Json }; Returns: boolean
                           },
"game_builder_create":
{ Args: { "city": string,"game_kind"?: string }; Returns: string
                           },
"game_builder_publish":
{ Args: { "draft": string,"expected_version": number }; Returns: string
                           },
"game_builder_save":
{ Args: { "draft": string,"expected_version": number,"payload": Json }; Returns: number
                           },
"game_builder_workspace":
{ Args: { "draft"?: string }; Returns: Json
                           },
"game_catalog":
{ Args: { "city"?: string,"game"?: string,"since"?: string }; Returns: Json
                           },
"game_cities":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"game_crew_list":
{ Args: { "game": string }; Returns: Json
                           },
"game_draft_review_preview":
{ Args: { "draft": string }; Returns: Json
                           },
"game_media_author":
{ Args: { "draft": string,"medium": string,"writing"?: boolean }; Returns: Json
                           },
"game_media_reserve":
{ Args: { "bytes": number,"draft": string,"medium": string,"mime": string,"slot": string,"stage": string }; Returns: Json
                           },
"game_media_room":
{ Args: { "game": string,"purpose": string,"stage": number }; Returns: Json
                           },
"game_media_stream":
{ Args: { "game": string,"medium": string,"purpose": string,"stage": number }; Returns: Json
                           },
"game_media_verify":
{ Args: { "medium": string }; Returns: boolean
                           },
"game_operation_workspace":
{ Args: { "game": string }; Returns: Json
                           },
"game_operator_team_stages":
{ Args: { "game": string,"stage"?: number,"team": string }; Returns: Json
                           },
"game_push_enabled":
{ Args: { "device": string,"game": string }; Returns: boolean
                           },
"game_result_contribution":
{ Args: { "game": string }; Returns: Json
                           },
"game_results_workspace":
{ Args: { "game": string }; Returns: Json
                           },
"game_review_queue":
{ Args: { "city"?: string,"page_offset"?: number,"search"?: string }; Returns: Json
                           },
"game_room":
{ Args: { "game": string }; Returns: Json
                           },
"game_room_history":
{ Args: { "game": string }; Returns: Json
                           },
"game_room_history_media":
{ Args: { "game": string,"medium": string,"purpose": string,"stage": number }; Returns: Json
                           },
"game_roster_workspace":
{ Args: { "game": string }; Returns: Json
                           },
"game_second_channel":
{ Args: { "answer": string,"game": string,"operation": string,"stage": number,"version": number }; Returns: Json
                           },
"game_sequenced_hint_media":
{ Args: { "game": string,"hint": string,"medium": string,"stage": number }; Returns: Json
                           },
"game_stage_respond":
{ Args: { "action": string,"game": string,"request_id": string,"stage": number }; Returns: Json
                           },
"game_telegram_delivery":
{ Args: { "game": string }; Returns: Json
                           },
"invite_game_guest":
{ Args: { "game": string,"nickname": string }; Returns: undefined
                           },
"invite_to_team":
{ Args: { "player_nickname": string }; Returns: undefined
                           },
"location_catalog":
{ Args: { "known_version"?: string }; Returns: Json
                           },
"lock_game_roster":
{ Args: { "game": string }; Returns: undefined
                           },
"manage_team":
{ Args: { "action": string,"motto"?: string,"picture"?: string,"player"?: string,"request_id": string,"team": string }; Returns: string
                           },
"mark_player_notice_read":
{ Args: { "notice": string }; Returns: undefined
                           },
"moderate_team_creation":
{ Args: { "approve": boolean,"reason"?: string,"request_id": string }; Returns: string
                           },
"my_team_creation":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"open_game_room_hint":
{ Args: { "game": string,"stage": number }; Returns: boolean
                           },
"open_sequenced_stage_hint":
{ Args: { "game": string,"hint": string,"stage": number }; Returns: boolean
                           },
"operate_game":
{ Args: { "action": string,"game": string,"message"?: string,"version": number }; Returns: string
                           },
"operator_games":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"password_login_target":
{ Args: { "p_nickname": string }; Returns: string
                           },
"password_signup_available":
{ Args: { "p_nickname": string }; Returns: boolean
                           },
"platform_directory":
{ Args: { "city"?: string,"page_offset"?: number,"search"?: string,"section": string }; Returns: Json
                           },
"player_account_deletion_status":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"player_avatar":
{ Args: { "p_handle": string,"p_version": string }; Returns: string
                           },
"player_card":
{ Args: { "p_handle"?: string }; Returns: Json
                           },
"player_handle_available":
{ Args: { "p_handle": string }; Returns: boolean
                           },
"player_notice_feed":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"player_notice_preferences":
{ Args: { "device"?: string }; Returns: Json
                           },
"player_notification_inbox":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"player_previews":
{ Args: { "handles": (string)[] }; Returns: Json
                           },
"player_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"player_telegram":
{ Args: { "p_action"?: string,"p_hash"?: string }; Returns: Json
                           },
"preview_command_notice":
{ Args: { "p_body"?: string,"p_city"?: string,"p_game"?: string,"p_push"?: boolean,"p_scope": string,"p_telegram"?: boolean,"p_title"?: string }; Returns: Json
                           },
"reject_game_draft":
{ Args: { "draft": string,"reason": string,"review_version": number }; Returns: string
                           },
"remember_telegram_identity":
{ Args: { "p_chat": number,"p_player": string,"p_subject": string }; Returns: boolean
                           },
"remove_game":
{ Args: { "expected"?: Json,"is_draft": boolean,"target": string }; Returns: Json
                           },
"reopen_game_results":
{ Args: { "game": string,"reason": string,"request_id": string,"version": number }; Returns: string
                           },
"reserve_telegram_city_welcome":
{ Args: { "p_cities": (string)[],"p_player": string }; Returns: Json
                           },
"reserve_telegram_onboarding":
{ Args: { "p_cities": (string)[],"p_player": string }; Returns: Json
                           },
"reserve_telegram_start":
{ Args: { "p_chat": number,"p_date": string,"p_update": number }; Returns: Json
                           },
"resolve_game_incident":
{ Args: { "action": string,"code"?: string,"game": string,"player"?: string,"reason"?: string,"request_id": string,"seconds"?: number,"stage"?: number,"team"?: string,"version": number }; Returns: string
                           },
"review_game_draft":
{ Args: { "approve": boolean,"draft": string,"note"?: string,"review_version": number }; Returns: string
                           },
"revoke_city_commander":
{ Args: { "assigned_at": string,"city": string,"commander": string,"reason": string,"request_id": string }; Returns: string
                           },
"save_crew_display":
{ Args: { "pins": (string)[],"revision": number,"team": string }; Returns: number
                           },
"save_player_look":
{ Args: { "p_accent": string,"p_backdrop": string,"p_pins": (string)[],"p_revision": number }; Returns: number
                           },
"save_player_profile":
{ Args: { "p_city": string,"p_edit_name"?: boolean,"p_name"?: string,"p_nickname": string }; Returns: undefined
                           },
"save_team_accent":
{ Args: { "p_accent": string,"p_previous": string,"p_team": string }; Returns: string
                           },
"season_player_ranking":
{ Args: { "city"?: string,"season_start"?: string }; Returns: Json
                           },
"season_team_ranking":
{ Args: { "city"?: string,"season_start"?: string }; Returns: Json
                           },
"send_command_notice":
{ Args: { "notice": string }; Returns: Json
                           },
"send_game_notice":
{ Args: { "game": string,"kind": string,"message": string,"stage"?: number,"team"?: string,"version": number }; Returns: string
                           },
"set_game_push_preference":
{ Args: { "device": string,"enabled": boolean,"game": string,"subscription_auth"?: string,"subscription_key"?: string,"subscription_url"?: string }; Returns: boolean
                           },
"set_game_telegram_preference":
{ Args: { "enabled": boolean,"game": string }; Returns: Json
                           },
"set_player_notice_preference":
{ Args: { "channel": string,"device"?: string,"enabled": boolean,"subscription_auth"?: string,"subscription_key"?: string,"subscription_url"?: string }; Returns: boolean
                           },
"submit_game_room_code":
{ Args: { "code": string,"game": string,"stage": number }; Returns: Json
                           },
"submit_game_room_riddle":
{ Args: { "answer": string,"game": string,"stage": number }; Returns: Json
                           },
"submit_game_roster":
{ Args: { "game": string,"guests": (string)[],"members": (string)[] }; Returns: undefined
                           },
"submit_game_roster_with_lead":
{ Args: { "game": string,"guests": (string)[],"lead": string,"members": (string)[] }; Returns: undefined
                           },
"submit_team_creation":
{ Args: { "motto"?: string,"name": string,"picture"?: string,"request_id": string }; Returns: string
                           },
"team_invite_candidates":
{ Args: { "needle": string }; Returns: {
              "nickname": string,"pending": boolean
            }[]
                           },
"team_join_workspace":
{ Args: { "search"?: string }; Returns: Json
                           },
"team_picture":
{ Args: { "application": boolean,"id": string }; Returns: string
                           },
"team_player_workspace":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"team_profile":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"team_screen_details":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"team_workspace":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"telegram_bot_event":
{ Args: { "p_action": string,"p_at"?: string,"p_chat"?: number,"p_hash"?: string,"p_label"?: string,"p_player"?: string }; Returns: Json
                           },
"telegram_mini_catalog":
{ Args: { "p_chat": number,"p_player": string }; Returns: Json
                           },
"telegram_mini_player":
{ Args: { "p_chat": number }; Returns: string
                           },
"telegram_mini_room":
{ Args: { "p_action": string,"p_args": Json,"p_chat": number,"p_game": string,"p_player": string }; Returns: Json
                           },
"telegram_recovery_target":
{ Args: { "p_nickname": string }; Returns: Json
                           },
"telegram_team_allowed":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"use_story_item":
{ Args: { "game": string,"item": string,"stage": number }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {

          }
        }
} as const
