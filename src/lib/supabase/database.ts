import type { Database as GeneratedDatabase } from "./database.types";

type PublicSchema = GeneratedDatabase["public"];
type Functions = PublicSchema["Functions"];

// PostgreSQL function signatures do not describe which arguments accept NULL.
type NullableArguments = {
  change_city_access: "city" | "game" | "invite" | "nickname";
  complete_player_profile: "p_name";
  dispatch_game_notice: "message" | "stage" | "team";
  edit_player_card: "p_avatar" | "p_name";
  entry_documents: "p_kind";
  game_audit_page: "before_at" | "before_id" | "team";
  operate_game: "message";
  player_telegram: "p_hash";
  resolve_game_incident: "code" | "player" | "seconds" | "stage" | "team";
  season_team_ranking: "city" | "season_start";
  send_game_notice: "message" | "stage" | "team";
  submit_team_creation: "motto" | "picture";
  manage_team: "motto" | "picture" | "player";
  platform_directory: "city" | "search";
  game_review_queue: "city" | "search";
};

// Send bigint cursor values as strings to keep their precision in JSON.
type TextArguments = {
  game_audit_page: "before_id";
  can_send_telegram_notice: "job";
  can_send_game_push: "job";
  finish_game_push_job: "job";
};

type ExtraArgument<Name, Arg, Map, Value> =
  Name extends keyof Map ? Arg extends Map[Name] ? Value : never : never;

type RpcArguments<Name extends keyof Functions, Args = Functions[Name]["Args"]> = {
  [Arg in keyof Args]: Args[Arg]
    | ExtraArgument<Name, Arg, NullableArguments, null>
    | ExtraArgument<Name, Arg, TextArguments, string>;
};

export type Database = Omit<GeneratedDatabase, "public"> & {
  public: Omit<PublicSchema, "Functions"> & {
    Functions: {
      [Name in keyof Functions]: Omit<Functions[Name], "Args"> & { Args: RpcArguments<Name> };
    };
  };
};
