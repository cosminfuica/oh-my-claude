--------------------------- MODULE AutomaticTurns ---------------------------
(***************************************************************************)
(* How the plugin starts turns by itself, and how the person stops that.   *)
(*                                                                         *)
(* The code is plugins/oh-my-claude/hooks/turns.ts, and the hooks on       *)
(* `prompt.submit`, `tool.call`, `turn.step` and `turn.complete` in        *)
(* register.ts. One action below is the code between two awaits, one act   *)
(* of the person, or one step of Claude Code. SKILL.md says which lines    *)
(* each action stands for, and how the steps of Claude Code were measured. *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS
  MaxActs,   \* how often the person acts
  MaxTurns,  \* how many turns and compactions start
  Without    \* the checks that a broken variant leaves out; {} is the code as it is

VARIABLES
  \* Variables of turns.ts, and `stopped` of the continuation state.
  interruptions, owed, later, stopped,
  \* The automatic prompts, `queued` and `entering` in turns.ts: one waits, and one has left the queue.
  waiting, starting,
  \* Plugin code that waits for something: how many turns are over whose hook on `turn.complete` has not begun, the hook
  \* that works, and the callback of startLater().
  ended, ending, firing,
  \* Claude Code: what runs, and the person's words in the queue.
  turn, compacting, agent, typed,
  \* For the bounds and the properties alone.
  acts, turns, began, ignored

prompts == <<waiting, starting>>
hooks == <<ended, ending, firing>>
claude == <<turn, compacting, agent, typed>>
counts == <<acts, turns, began, ignored>>
vars == <<interruptions, owed, later, stopped, prompts, hooks, claude, counts>>

Has(check) == check \notin Without

(***************************************************************************)
(* Every automatic turn carries `before`, the count of interruptions when  *)
(* it was decided, and for the properties `missed`: what the person did    *)
(* since the plugin began to decide, and how far the turn was by then.     *)
(***************************************************************************)
Nothing == [is |-> FALSE, before |-> 0, missed |-> {}]
NotFiring == [at |-> "no", free |-> FALSE, before |-> 0, missed |-> {}]
NoPrompt == [from |-> "nobody", before |-> 0, missed |-> {}]

Init ==
  /\ interruptions = 0 /\ owed = FALSE /\ later = "none" /\ stopped = FALSE
  /\ waiting = NoPrompt /\ starting = NoPrompt
  /\ ended = 0 /\ ending = Nothing /\ firing = NotFiring
  /\ turn = "theirs" /\ compacting = FALSE /\ agent \in BOOLEAN /\ typed = FALSE
  /\ acts = 0 /\ turns = 0 /\ began = {} /\ ignored = {}

\* Claude Code takes the next prompt out of the queue as soon as a turn is over. It waits for the hooks on
\* `turn.complete` before it starts a turn, but 3 seconds at most. The model lets it start at any time.
IsIdle == turn = "none" /\ ~compacting /\ starting.from = "nobody"

(***************************************************************************)
(* The person.                                                             *)
(***************************************************************************)
Sees(one, act, stage) == [one EXCEPT !.missed = @ \cup {<<act, stage>>}]

PersonActs(act) ==
  /\ acts < MaxActs
  /\ acts' = acts + 1
  /\ ending' = IF ending.is THEN Sees(ending, act, "deciding") ELSE ending
  /\ firing' = IF firing.at # "no" THEN Sees(firing, act, "deciding") ELSE firing
  /\ waiting' = IF waiting.from # "nobody" THEN Sees(waiting, act, "waiting") ELSE waiting
  /\ starting' = IF starting.from # "nobody" THEN Sees(starting, act, "starting") ELSE starting

DropTurn ==
  /\ interruptions' = interruptions + 1
  /\ owed' = FALSE
  /\ later' = "none"

\* /stop-continuation, and with it /stop-all. It works at any time, also during a turn and a compaction.
PersonStops ==
  /\ PersonActs("stop") /\ DropTurn
  /\ stopped' = TRUE
  /\ UNCHANGED <<ended, claude, turns, began, ignored>>

\* The hook hears typed words at once, also while a turn runs. /ulw-execute and /ulw-loop switch automatic turns on again.
PersonWrites ==
  /\ PersonActs("write") /\ DropTurn
  /\ typed' = TRUE
  /\ stopped' \in {stopped, FALSE}
  /\ UNCHANGED <<ended, turn, compacting, agent, turns, began, ignored>>

\* /goal resume switches automatic turns on again and is no interruption. beginGoal() may set a timer.
PersonResumes ==
  /\ stopped /\ acts < MaxActs
  /\ acts' = acts + 1
  /\ stopped' = FALSE
  /\ later' \in {"armed", later}
  /\ UNCHANGED <<interruptions, owed, prompts, hooks, claude, turns, began, ignored>>

\* No to a permission question. The hook on `tool.call` hears it, and Claude Code ends the turn.
PersonSaysNo ==
  /\ turn # "none"
  /\ PersonActs("no")
  /\ IF Has("the count of a No") THEN DropTurn ELSE UNCHANGED <<interruptions, owed, later>>
  /\ turn' = "none" /\ ended' = ended + 1
  /\ UNCHANGED <<stopped, compacting, agent, typed, turns, began, ignored>>

(***************************************************************************)
(* startTurn(): one prompt waits at a time, and stands for the turn that   *)
(* was decided last.                                                       *)
(***************************************************************************)
StartTurn(from, missed) ==
  /\ later' = "none"
  /\ owed' = TRUE
  /\ waiting' = [from |-> IF waiting.from = "nobody" THEN from ELSE waiting.from,
                 before |-> interruptions, missed |-> missed]

TurnEnds ==
  /\ turn # "none"
  /\ turn' = "none" /\ ended' = ended + 1
  /\ UNCHANGED <<interruptions, owed, later, stopped, prompts, ending, firing, compacting, agent, typed, counts>>

(***************************************************************************)
(* The hook on `turn.complete`. Claude Code runs it for one turn after the *)
(* other. After a No it decides on nothing, which the model does not need. *)
(***************************************************************************)
TurnEndIsTold ==
  /\ ended > 0 /\ ~ending.is
  /\ ended' = ended - 1
  /\ ending' = [is |-> TRUE, before |-> interruptions, missed |-> {}]
  /\ UNCHANGED <<interruptions, owed, later, stopped, prompts, firing, claude, counts>>

TurnEndDoesNothing ==
  /\ ending.is
  /\ ending' = Nothing
  /\ UNCHANGED <<interruptions, owed, later, stopped, prompts, ended, firing, claude, counts>>

\* goalTurnEnd() gives the person time, or looks after agents later. Nothing asks whether the person acted meanwhile.
TurnEndArmsTimer ==
  /\ ending.is
  /\ ending' = Nothing
  /\ later' = "armed"
  /\ UNCHANGED <<interruptions, owed, stopped, prompts, ended, firing, claude, counts>>

TurnEndStartsTurn ==
  /\ ending.is
  /\ ~stopped
  /\ interruptions = ending.before \/ ~Has("the count at the turn end")
  /\ StartTurn("turnEnd", ending.missed)
  /\ ending' = Nothing
  /\ UNCHANGED <<interruptions, stopped, starting, ended, firing, claude, counts>>

(***************************************************************************)
(* The callback of startLater().                                           *)
(***************************************************************************)
\* What isOccupied() may answer. Beside an agent at work a compaction looks free, and so can a turn that started while
\* the hook on the end of the one before still worked.
MayBeFree == IF agent THEN BOOLEAN ELSE {IsIdle /\ ended = 0 /\ ~ending.is}

TimerAsks ==
  /\ later = "armed" /\ firing.at = "no"
  /\ later' = "firing"
  /\ \E free \in MayBeFree : firing' = [at |-> "asked", free |-> free, before |-> 0, missed |-> {}]
  /\ UNCHANGED <<interruptions, owed, stopped, prompts, ended, ending, claude, counts>>

TimerGoesOn ==
  /\ firing.at = "asked"
  /\ IF later # "firing" /\ Has("the look at the timer")
       THEN firing' = NotFiring /\ UNCHANGED later
     ELSE IF ~firing.free
       THEN firing' = NotFiring /\ later' = "armed"
     ELSE firing' = [firing EXCEPT !.at = "deciding", !.before = interruptions] /\ later' = "none"
  /\ UNCHANGED <<interruptions, owed, stopped, prompts, ended, ending, claude, counts>>

\* goalTurn() answers with a turn or with nothing, and with nothing while continuation is off.
TimerDecides ==
  /\ firing.at = "deciding"
  /\ \/ firing' = NotFiring
     \/ ~stopped /\ interruptions = firing.before /\ firing' = [firing EXCEPT !.at = "appending"]
  /\ UNCHANGED <<interruptions, owed, later, stopped, prompts, ended, ending, claude, counts>>

TimerSubmits ==
  /\ firing.at = "appending"
  /\ firing' = NotFiring
  /\ IF interruptions = firing.before \/ ~Has("the count after appending")
       THEN StartTurn("timer", firing.missed)
       ELSE UNCHANGED <<later, owed, waiting>>
  /\ UNCHANGED <<interruptions, stopped, starting, ended, ending, claude, counts>>

(***************************************************************************)
(* Claude Code takes the next prompt. The person's words go first.         *)
(***************************************************************************)
TurnStarts(what) == turn' = what /\ turns' = turns + 1

TheirTurnStarts ==
  /\ IsIdle /\ typed /\ turns < MaxTurns
  /\ TurnStarts("theirs")
  /\ typed' = FALSE
  /\ UNCHANGED <<interruptions, owed, later, stopped, prompts, hooks, compacting, agent, acts, began, ignored>>

\* The end of a background command, a monitor or an agent starts a turn. The hook hears it and cancels the timer, unless
\* the end of the turn before arms one after that.
WakeTurnStarts ==
  /\ IsIdle /\ ~typed /\ turns < MaxTurns
  /\ TurnStarts("wake")
  /\ later' \in {"none", later}
  /\ UNCHANGED <<interruptions, owed, stopped, prompts, hooks, compacting, agent, typed, acts, began, ignored>>

\* The hook does not hear /compact.
CompactingStarts ==
  /\ IsIdle /\ ~typed /\ turns < MaxTurns
  /\ compacting' = TRUE /\ turns' = turns + 1
  /\ UNCHANGED <<interruptions, owed, later, stopped, prompts, hooks, turn, agent, typed, acts, began, ignored>>

CompactingEnds ==
  /\ compacting
  /\ compacting' = FALSE
  /\ UNCHANGED <<interruptions, owed, later, stopped, prompts, hooks, turn, agent, typed, counts>>

\* ownTurn(), as a prompt that a hook sent leaves the queue: it passes with the turn that is owed, or it is dropped.
\* A timer that the prompt cancelled starts again when the prompt is dropped.
HookHearsOwnPrompt ==
  /\ IsIdle /\ ~typed /\ waiting.from = "turnEnd"
  /\ LET passes == owed \/ ~Has("the look at what is owed")
     IN /\ starting' = IF passes THEN waiting ELSE NoPrompt
        /\ later' = IF passes THEN "none" ELSE later
  /\ waiting' = NoPrompt /\ owed' = FALSE
  /\ UNCHANGED <<interruptions, stopped, hooks, claude, counts>>

\* The plugin's own hook on `prompt.submit` never hears a prompt that a timer sent. startTurn() learns that it is in.
TimerPromptIsIn ==
  /\ IsIdle /\ ~typed /\ waiting.from = "timer"
  /\ starting' = waiting /\ waiting' = NoPrompt
  /\ UNCHANGED <<interruptions, owed, later, stopped, hooks, claude, counts>>

\* callOff() compares the count once more, in the hook on `turn.step` before the first request. A turn that is called off
\* is over at once: it asks the model nothing, and the hook on `turn.complete` lets nothing follow.
AutomaticTurnStarts ==
  /\ starting.from # "nobody" /\ turns < MaxTurns
  /\ IF interruptions # starting.before /\ Has("the count at the start")
       THEN UNCHANGED <<turn, turns, began, ignored>>
       ELSE /\ TurnStarts("auto")
            /\ began' = began \cup {starting.from}
            /\ ignored' = ignored \cup {<<starting.from, one[1], one[2]>> : one \in starting.missed}
  /\ starting' = NoPrompt
  /\ UNCHANGED <<interruptions, owed, later, stopped, waiting, hooks, compacting, agent, typed, acts>>

Next ==
  \/ PersonStops \/ PersonWrites \/ PersonResumes \/ PersonSaysNo
  \/ TurnEnds \/ TurnEndIsTold \/ TurnEndDoesNothing \/ TurnEndArmsTimer \/ TurnEndStartsTurn
  \/ TimerAsks \/ TimerGoesOn \/ TimerDecides \/ TimerSubmits
  \/ TheirTurnStarts \/ WakeTurnStarts \/ CompactingStarts \/ CompactingEnds
  \/ HookHearsOwnPrompt \/ TimerPromptIsIn \/ AutomaticTurnStarts

Spec == Init /\ [][Next]_vars

(***************************************************************************)
(* The promise of turns.ts: "A turn decided before the last time must not  *)
(* start." It is split by how far the turn was when the person acted, so   *)
(* that each way to break it shows by itself.                              *)
(***************************************************************************)
Heeds(act, stage, from) == \A one \in ignored : ~(one[1] \in from /\ one[2] \in act /\ one[3] = stage)
Off == {"stop", "write"}

\* The person stops or writes while the plugin still decides on the turn.
DecisionYields == Heeds(Off, "deciding", {"turnEnd", "timer"})

\* The person stops or writes while a turn that follows from the last one waits in the queue.
WaitingTurnYields == Heeds(Off, "waiting", {"turnEnd"})

\* The same for a turn that the goal's timer sent.
WaitingTimerTurnYields == Heeds(Off, "waiting", {"timer"})

\* The person says No in a turn that runs while the plugin decides on an automatic one, or while one waits.
NoIsHeeded == \A one \in ignored : one[2] # "no"

\* The person stops or writes after the prompt has left the queue and before its turn asks the model. That lasts as long
\* as the hook on `turn.complete` of the turn before, and 3 seconds at most.
StartingTurnYields == Heeds(Off, "starting", {"turnEnd", "timer"})

\* Not promises. Both must break, or the model starts no automatic turns and the rest holds for nothing.
NeverFromATurnEnd == "turnEnd" \notin began
NeverFromATimer == "timer" \notin began
=============================================================================
