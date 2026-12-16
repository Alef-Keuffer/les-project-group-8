/**
 * `CLOSED` is past the deadline, including a Pool its Creator closed early (ADR 0009);
 * `RESOLVED` is a Closed Pool with at least one Bet, all resolved (US54).
 */
export type PoolStatus = 'OPEN' | 'CLOSED' | 'RESOLVED';
export type BetStatus = PoolStatus;
export type BetPresentation = 'radio' | 'dropdown';
/** When a Pool's readers see everyone's Picks and a Bet's Resolution (US48, ADR 0009). */
export type PickVisibility = 'always' | 'at_bet_deadline' | 'at_pool_deadline' | 'at_reveal_time';
/** What kind of answer a Bet accepts; presentation only applies to choice Bets. */
export type AnswerType = 'choice' | 'text';

export interface UserSummary {
	id: string;
	name: string;
}

/** The logged-in User returned by `GET /me` and `PATCH /me`, including personal settings (US53). */
export interface CurrentUser extends UserSummary {
	/** Ask for confirmation before saving a Bet Resolution; on by default until turned off. */
	confirm_before_resolution: boolean;
}

/** `PATCH /me`: the logged-in User's changes; a field left out keeps its value (US30, US53). */
export interface UpdateMeInput {
	name?: string;
	confirm_before_resolution?: boolean;
}

export interface LeaderboardEntry {
	user: UserSummary;
	wins: number;
	losses: number;
	rank: number;
	/** Has Picks here but is no longer a Member; not whether they left or were removed (US38). */
	former_member: boolean;
}

export interface RecordPool {
	id: string;
	name: string;
}

/** A Pool the User played in, as the Record's Pool picker offers it (US34). */
export interface PlayedPool extends RecordPool {
	/** Anyone reads a listed Pool; an unlisted one is here only for its Members. */
	listed: boolean;
	/** The viewer also has a Pick here: false when logged out, true on their own Record. */
	viewer_played: boolean;
}

/** A User and the Pools they played that the viewer can read; the User is named even with none. */
export interface PlayedPools {
	user: UserSummary;
	pools: PlayedPool[];
}

export interface UserRecord {
	user: UserSummary;
	pools: RecordPool[];
	wins: number;
	losses: number;
	/** Selected Pools that are resolved with every Bet revealed; only these can be Pool wins. */
	pools_resolved: number;
	/** Pool wins: the resolved Pools where the User is first on the Leaderboard, alone or tied. */
	pools_won: number;
}

export interface Outcome {
	id: string;
	label: string;
}

/** The viewer's place in a Pool; the Creator is a `member` (ADR 0011). */
export type MembershipStatus = 'none' | 'requested' | 'member';

/** A Pool the viewer can read. */
export interface Pool {
	view: 'full';
	id: string;
	name: string;
	description: string;
	deadline: string;
	/** When the Pool reveals Picks and results; defaults to at_bet_deadline (US48). */
	pick_visibility: PickVisibility;
	/** Set only when pick_visibility is at_reveal_time. */
	reveal_at: string | null;
	status: PoolStatus;
	creator: UserSummary;
	decider: UserSummary;
	bets: Bet[];
	created_at: string;
	/** Listed Pools are in Explore and anyone can read them; new Pools are unlisted. */
	listed: boolean;
	membership: MembershipStatus;
	/** The Members, the Creator first, then by name (US38). */
	members: UserSummary[];
	/** Closed, unresolved Bets; returned to the Creator only (US54). */
	awaiting_resolution_count?: number;
}

/** What a non-Member sees of an unlisted Pool: enough to ask to join it (US37). */
export interface PoolPreview {
	view: 'preview';
	id: string;
	name: string;
	description: string;
	deadline: string;
	status: PoolStatus;
	creator: UserSummary;
	listed: false;
	membership: 'none' | 'requested';
}

/** A Pool on home's list, with no Bets (US39). */
export interface PoolSummary {
	id: string;
	name: string;
	description: string;
	deadline: string;
	status: PoolStatus;
	creator: UserSummary;
	listed: boolean;
	membership: MembershipStatus;
	bet_count: number;
	/** Closed, unresolved Bets; returned to the Creator only (US54). */
	awaiting_resolution_count?: number;
}

/** Home's list (US39): `mine` is what the User created or joined, `explore` the listed Pools. */
export type PoolScope = 'mine' | 'explore';
/** `closed` means past the deadline, including Resolved Pools (US54). */
export type PoolStatusFilter = 'all' | 'open' | 'closed';
/** Only with `mine`: `joined` is a Member's Pools they did not create. */
export type PoolRoleFilter = 'all' | 'created' | 'joined';

export interface PoolQuery {
	scope: PoolScope;
	status: PoolStatusFilter;
	role: PoolRoleFilter;
}

/** `GET /pools/{id}`: the Pool, or its preview; `view` tells them apart. */
export type PoolView = Pool | PoolPreview;

/** A pending Join request or a membership, as the join endpoints return it. */
export interface Membership {
	pool_id: string;
	user: UserSummary;
	status: 'requested' | 'member';
	created_at: string;
}

/** A pending Join request, as the Pool's Creator sees it. */
export interface JoinRequest {
	user: UserSummary;
	created_at: string;
}

/** A User with Picks in a Pool who is no longer its Member, as the Creator sees them (US38). */
export interface FormerMember {
	user: UserSummary;
	picks: number;
}

export type Resolution = { type: 'choice'; winning_outcome_id: string } | { type: 'text' };

export interface Bet {
	id: string;
	pool_id: string;
	statement: string;
	answer_type: AnswerType;
	presentation: BetPresentation;
	resolution: Resolution | null;
	/** Whether this Bet's Picks and result are public to readers (US48). */
	revealed: boolean;
	/** Creator-only count shared by the Pool view (US51) and the Bet edit response (US50). */
	pick_count?: number;
	options: Outcome[];
	created_at: string;
}

export interface CreatePoolInput {
	name: string;
	description: string;
	deadline: string;
	/** Defaults to false: a new Pool is unlisted. */
	listed?: boolean;
	/** Defaults to at_bet_deadline. */
	pick_visibility?: PickVisibility;
	/** UTC ISO, in the future; required when pick_visibility is at_reveal_time (US48). */
	reveal_at?: string | null;
}

/** `PATCH /pools/{id}`: the Creator's changes; a field left out keeps its value (US45, US49, US48). */
export interface UpdatePoolInput {
	name?: string;
	description?: string;
	listed?: boolean;
	/** UTC ISO, in the future; refused once the Pool is closed. */
	deadline?: string;
	pick_visibility?: PickVisibility;
	reveal_at?: string | null;
}

export type CreateBetInput =
	| { answer_type: 'choice'; statement: string; options: string[]; presentation: BetPresentation }
	| { answer_type: 'text'; statement: string };

/** The body of a saved Pick: an Outcome for choice Bets, free text for text Bets. */
export type PickAnswer = { outcome_id: string } | { answer_text: string };

export type Judgements = Record<string, boolean>;
export type ResolveBetInput = { winning_outcome_id: string } | { judgements: Judgements };

export interface Pick {
	id: string;
	bet_id: string;
	user_id: string;
	user: UserSummary;
	/** Exactly one of these is set, matching the Bet's answer type. */
	outcome_id: string | null;
	answer_text: string | null;
	is_correct?: boolean;
	created_at: string;
	/** The Pick's User is no longer a Member of its Pool (US38). */
	former_member: boolean;
	/** The Bet is resolved but its result stays hidden until the reveal (US48). */
	results_at_reveal: boolean;
}
