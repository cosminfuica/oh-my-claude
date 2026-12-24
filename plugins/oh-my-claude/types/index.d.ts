export type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'dropped'

/** One phase of the `todo` tool's list. Task texts are their own identifiers. */
export type TodoPhase = { phase: string; tasks: { task: string; status: TodoStatus }[] }

/**
 * What `create_goal` started. Times are epoch milliseconds. The goal is at work from `startedAt` to `endedAt`:
 * a pause ends it, and going on moves `startedAt` by the time that was lost.
 */
export type Goal = {
  objective: string
  status: 'active' | 'paused' | 'blocked' | 'complete'
  reason?: string
  /** What stopped the goal, if neither a command nor the model did. The person's next message wakes such a goal. */
  stoppedBy?: 'guard' | 'stop'
  createdAt: number
  updatedAt: number
  startedAt: number
  endedAt?: number
  /** Turns this plugin started for the goal, and how many of them since the person last wrote. */
  continuations: number
  unattended: number
  tokens: number
}

/** What the turns of a goal had in common, counted since the person last wrote. */
export type GoalStreak = {
  /** Replies in a row that made no progress, that used no tool, that asked something, and that `said` the same. */
  idle: number
  toolless: number
  asked: number
  repeated: number
  said: string
  /** Replies in a row that the output limit cut off. */
  cut: number
  /** Turns started since the last progress, and since the last reply that differed from the one before it. */
  stalled: number
  started: number
  /** The todo counts and the reply of the last turn, and those the last started turn went out from. */
  now: string
  before?: string
}

/** A question the person may answer while the work goes on. Times are epoch milliseconds. */
export type OpenQuestion = {
  /** The tool call that asked it. */
  id: string
  questions: {
    header: string
    question: string
    options: { label: string; description?: string }[]
    multiSelect: boolean
  }[]
  /** Without an answer, the action it is about must not happen. */
  required: boolean
  /** What the person gave each question so far: the choices they ticked, or their own words alone. */
  answers: string[][]
  /** The place of the question that is asked now, and what stands in its field, not sent yet. */
  at: number
  typed: string
  askedAt: number
  /** The time limit, counted from the last thing the person did with the question, and when it ends. */
  idleMs: number
  deadline: number
}

/** What the recall advisor did in this session, for the side panel. */
export type MemoryActivity = {
  wakes: number
  lastWakeAt?: number
  hasFailed?: boolean
  waiting: number
  surfaced: number
}

/** The person's prompts in one session, how many came before the last saved note, and whether a compaction is new. */
export type MemoryCounts = { prompts: number; savedAt: number; hasCompacted: boolean }

/** One agent this session started. `end` is how it ended, which `$.agent.list()` forgets after a while. */
export type PanelAgent = {
  id: string
  name: string
  startedAt: number
  /** Agents of a workflow run are in no list, so their state is only known from their end. */
  isWorkflow: boolean
  endedAt?: number
  end?: 'finished' | 'failed' | 'cancelled'
  cost?: number
}

export type PanelTool = { name: string; detail?: string }

/** The main conversation's tokens without cache traffic, and the last turn's cache hits in percent. */
export type PanelTokens = { input: number; output: number; cacheHit: number }

/** A changed file: git's two status letters, and the lines added and removed where git counts them. */
export type PanelFile = { xy: string; path: string; added?: number; removed?: number }

/** What a click on a panel row opened. */
export type PanelView =
  | { title: string; text: string }
  | { title: string; files: { path: string; patch: string }[]; note?: string }

/** The language the person asked for, and the one they write in: null for Latin letters, which could be many. */
export type ReplyLanguage = { requested?: string; written?: string | null }

declare module 'claude-code' {
  /** What the plugin keeps for one session. Each component owns the keys under its name. */
  interface PluginState {
    'oh-my-claude': {
      // ultrawork
      /** The conversation holds the ultrawork directive. */
      ultrawork_armed: boolean
      ultrawork_fanout_reminded: boolean
      /** The path of the notepad this session made. */
      ultrawork_notepad: string

      // continuation
      /** `count` automatic turns for a plan or loop since the person last wrote, the last one for `signature`. */
      continuation: { stopped: boolean; count: number; signature: string | null }

      // todo
      todos: TodoPhase[]
      /** The session's first request, the newest one, and the one the list serves. */
      todo_ask: { first: string; newest: string; serves?: string }
      /** Automatic turns in a row that closed no task, the tasks open at the last, and whether the person was told. */
      todo_nudges: { count: number; isTold: boolean; open: string[] }

      // goal
      goal: Goal | null
      goal_streak: GoalStreak
      /** `/goal-wake lanes`: a goal that waits for agents is not looked at while they run. */
      goal_wake: 'default' | 'lanes'

      // ask-user
      /** The open questions, oldest first. */
      questions: OpenQuestion[]

      // delegation
      /** The person asked for a plan, and work on a plan has begun. The plan agents run between the two. */
      plan_requested: boolean
      plan_executing: boolean
      /** The plan files this session read or wrote, latest last. */
      plans_touched: { path: string; count: number }[]
      /** The read-only agents that workflows started, type by agent id. */
      workflow_agents: StateFamily<string>

      // memory
      memory_activity: MemoryActivity
      /** Notes this session has shown or read, by their path in the memory folder. */
      memory_known: string[]
      memory_counts: MemoryCounts

      // rules
      /** The rule files the main conversation holds, by the hash of their text. */
      rules: Record<string, { name: string; source: string }>

      // claim-receipt
      /**
       * `epoch` counts the prompts people sent, `flags` are the unsupported claims since the last one, and
       * `note` is what the model reads with the next prompt.
       */
      claim_receipt: { epoch: number; nudgedEpoch: number; flags: string[]; note?: string }

      // fallback-architect
      /** The last automatic switch away from Fable, while it lasts. */
      fallback: { from: string; to: string; isTold: boolean } | null

      // handoff
      /**
       * The person's newest request, whether the hint about a fresh session is switched off, and what the last reply
       * told: until when the cache lasts, and whether the person pays with a plan.
       */
      handoff: { request?: string; isDismissed?: boolean; expiresAt?: number; isOnPlan?: boolean }

      // reply-language
      reply_language: ReplyLanguage

      // side-panel
      panel_agents: PanelAgent[]
      panel_tools: PanelTool[]
      panel_tokens: PanelTokens
      panel_changes: { branch?: string; files: PanelFile[] } | null
      panel_view: PanelView

      // files
      /** The files that compactions took out of the conversation, the newest last: `R`, `W` and `E` by path. */
      files_compacted: Record<string, string>
    }
  }
}
