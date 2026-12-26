--------------------------- MODULE AutomaticTurns ---------------------------
(***************************************************************************)
(* How the plugin starts turns by itself, and how the person stops that.   *)
(*                                                                         *)
(* The code is plugins/oh-my-claude/hooks/turns.ts, and the hooks on       *)
(* `prompt.submit`, `session.stop`, `session.append`, `tool.call`,         *)
(* `turn.step` and `turn.complete` in register.ts. One action below is the *)
(* code between two awaits, one act of the person, or one step of Claude   *)
(* Code. SKILL.md says which lines each action stands for, and how the     *)
(* steps of Claude Code were measured.                                     *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS
  MaxActs,   \* how often the person acts
  MaxTurns,  \* how many turns and compactions start
  Without    \* the checks that a broken variant leaves out; {} is the code as it is

VARIABLES
  \* Variables of turns.ts, and `stopped` of the continuation state.
  interruptions, owed, later, stopped,
  \* `isRefused` in turns.ts, a No whose turn is not known to be over yet, and `wait`, which follows from it or from Esc.
  refused, awaited,
  \* `typed` in turns.ts, the words that no request has taken in as far as the plugin knows. `noted` says when they came:
  \* over the "last" turn that asked the model or after it, over the "next" one before it asks, or "nothing". `hadToSay`
  \* is `wait` in there: a No or Esc came before them.
  noted, hadToSay,
  \* `queued` in turns.ts, the automatic prompt that waits, and the prompt that has left the queue and whose turn has not
  \* asked the model yet. `entering` in turns.ts is an automatic one.
  waiting, starting,
  \* Plugin code that waits for something: how many turns are over whose hook on `turn.complete` has not begun, the hook
  \* that works, and the callback of startLater().
  ended, ending, firing,
  \* Claude Code: what runs, and the person's words in the queue.
  turn, compacting, typed,
  \* For the bounds and the properties alone. `waits`: the person stopped the work or said No, and not yet how to go on.
  \* `waited`: they said No before they typed the words that still wait.
  acts, turns, ignored, waits, waited

prompts == <<waiting, starting>>
hooks == <<ended, ending, firing>>
claude == <<turn, compacting, typed>>
counts == <<acts, turns, ignored, waits, waited>>
no == <<refused, awaited, noted, hadToSay>>
vars == <<interruptions, owed, later, stopped, no, prompts, hooks, claude, counts>>

Has(check) == check \notin Without

(***************************************************************************)
(* Every automatic turn carries `before`, the count of interruptions when  *)
(* it was decided, and for the properties `missed`: what the person did    *)
(* since the plugin began to decide, and how far the turn was by then.     *)
(***************************************************************************)
Nothing == [is |-> FALSE, before |-> 0, missed |-> {}]
NotFiring == [at |-> "no", free |-> FALSE, before |-> 0, missed |-> {}]
\* `words`: the first request of the turn has words of the person in it. That is `hasWords` in turns.ts.
NoPrompt == [from |-> "nobody", before |-> 0, missed |-> {}, words |-> FALSE]

Init ==
  /\ interruptions = 0 /\ owed = FALSE /\ later = "none" /\ stopped = FALSE
  /\ refused = FALSE /\ awaited = FALSE /\ noted = "nothing" /\ hadToSay = FALSE
  /\ waiting = NoPrompt /\ starting = NoPrompt
  /\ ended = 0 /\ ending = Nothing /\ firing = NotFiring
  /\ turn = "other" /\ compacting = FALSE /\ typed = FALSE
  /\ acts = 0 /\ turns = 0 /\ ignored = {} /\ waits = {} /\ waited = FALSE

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
  \* After Esc nobody waits for an answer to words that are in there.
  /\ starting' = [(IF starting.from \in {"turnEnd", "timer"} THEN Sees(starting, act, "starting") ELSE starting)
                   EXCEPT !.words = @ /\ act # "esc"]

DropTurn ==
  /\ interruptions' = interruptions + 1
  /\ owed' = FALSE
  /\ later' = "none"

\* /stop-continuation, and with it /stop-all. It works at any time, also during a turn and a compaction.
PersonStops ==
  /\ PersonActs("stop") /\ DropTurn
  /\ stopped' = TRUE /\ waits' = waits \cup {"stop"}
  /\ UNCHANGED <<no, ended, claude, turns, ignored, waited>>

\* endWait(): the person says how to go on.
EndWait == refused' = FALSE /\ awaited' = FALSE

\* The hook hears typed words at once, also while a turn runs. They end the wait after a No, unless the person takes them
\* back, and then together with those that they typed over the same turn before. /ulw-execute and /ulw-loop also switch
\* automatic turns on again after a stop. An answer to a question of the plugin stands for the same.
PersonWrites ==
  /\ PersonActs("write") /\ DropTurn /\ EndWait
  /\ typed' = TRUE
  /\ noted' = IF starting.from = "nobody" THEN "last" ELSE "next"
  /\ \/ /\ hadToSay' = (awaited \/ refused \/ (hadToSay /\ noted = noted'))
        /\ waits' = waits \ {"no"} /\ waited' = (waited \/ "no" \in waits)
        /\ UNCHANGED stopped
     \/ /\ stopped' = FALSE /\ hadToSay' = FALSE
        /\ waits' = {} /\ waited' = FALSE
  /\ UNCHANGED <<ended, turn, compacting, turns, ignored>>

\* noteBoxText(): the words are back in the prompt box, and count for nothing.
PersonTakesBack ==
  /\ typed /\ acts < MaxActs
  /\ acts' = acts + 1
  /\ typed' = FALSE /\ noted' = "nothing" /\ hadToSay' = FALSE
  /\ awaited' = (awaited \/ (hadToSay /\ Has("the words that were taken back")))
  /\ waits' = waits \cup (IF waited THEN {"no"} ELSE {}) /\ waited' = FALSE
  /\ UNCHANGED <<interruptions, owed, later, stopped, refused, prompts, hooks, turn, compacting, turns, ignored>>

\* This is no interruption. /goal resume switches automatic turns on again, and beginGoal() may set a timer. The output
\* of a `!` command ends the wait too, but no stop by command.
PersonResumes ==
  /\ stopped \/ refused \/ awaited
  /\ acts < MaxActs
  /\ acts' = acts + 1 /\ EndWait /\ hadToSay' = FALSE
  /\ \/ stopped' = FALSE /\ waits' = {} /\ later' \in {"armed", later}
     \/ waits' = waits \ {"no"} /\ UNCHANGED <<stopped, later>>
  /\ waited' = FALSE
  /\ UNCHANGED <<interruptions, owed, noted, prompts, hooks, claude, turns, ignored>>

\* No to a permission question. The hook on `tool.call` hears it, and Claude Code ends the turn. Words that the person
\* typed over the turn begin the next one, so nobody waits for more.
PersonSaysNo ==
  /\ turn # "none"
  /\ PersonActs("no")
  /\ IF Has("the count of a No") THEN DropTurn ELSE UNCHANGED <<interruptions, owed, later>>
  /\ refused' = TRUE
  /\ waits' = waits \cup (IF typed THEN {} ELSE {"no"}) /\ waited' = (waited \/ typed)
  /\ turn' = "none" /\ ended' = ended + 1
  /\ UNCHANGED <<stopped, awaited, noted, hadToSay, compacting, typed, turns, ignored>>

\* noteStop(): Esc or Stop ends what runs, and an app has a Stop also while nothing does. The hook hears it at once, but of
\* the end of the turn like of any other. Claude Code refuses automatic prompts from then on, until the person sends what
\* begins a turn. The model leaves that out, so that nothing here rests on it.
PersonPressesEsc ==
  /\ PersonActs("esc")
  /\ IF Has("the count of an Esc") THEN DropTurn ELSE UNCHANGED <<interruptions, owed, later>>
  /\ awaited' = (awaited \/ Has("the Esc as it happens"))
  /\ waits' = waits \cup {"no"}
  /\ turn' = "none" /\ compacting' = FALSE
  /\ ended' = IF turn = "none" THEN ended ELSE ended + 1
  /\ UNCHANGED <<stopped, refused, noted, hadToSay, typed, turns, ignored, waited>>

\* beginWait(): the wait begins once the turn of the No is known to be over. Words over that turn begin the next one.
Known == awaited \/ (refused /\ noted # "last")

(***************************************************************************)
(* startTurn(): one prompt waits at a time, and stands for the turn that   *)
(* was decided last.                                                       *)
(***************************************************************************)
StartTurn(from, missed) ==
  /\ later' = "none"
  /\ owed' = TRUE
  /\ waiting' = [from |-> IF waiting.from = "nobody" THEN from ELSE waiting.from,
                 before |-> interruptions, missed |-> missed, words |-> FALSE]

TurnEnds ==
  /\ turn # "none"
  /\ turn' = "none" /\ ended' = ended + 1
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, prompts, ending, firing, compacting, typed, counts>>

\* noteDelivery(), before a later request of a turn. That request takes in what the person has typed over the turn.
RequestTakesIn ==
  /\ turn # "none" /\ typed
  /\ typed' = FALSE /\ waited' = FALSE
  /\ IF Has("the words that a request took in")
       THEN noted' = "nothing" /\ hadToSay' = FALSE
       ELSE UNCHANGED <<noted, hadToSay>>
  /\ UNCHANGED <<interruptions, owed, later, stopped, refused, awaited, prompts, hooks, turn, compacting, acts, turns, ignored, waits>>

\* noteDelivery(): Claude Code may compact the conversation before the first request of a turn. That request then takes in
\* what the person types meanwhile, and no other turn answers it.
CompactionTakesIn ==
  /\ starting.from # "nobody" /\ typed
  /\ starting' = [starting EXCEPT !.words = TRUE]
  /\ typed' = FALSE /\ waited' = FALSE /\ noted' = "nothing" /\ hadToSay' = FALSE
  /\ UNCHANGED <<interruptions, owed, later, stopped, refused, awaited, waiting, hooks, turn, compacting, acts, turns, ignored, waits>>

(***************************************************************************)
(* The hook on `turn.complete`. Claude Code runs it for one turn after the *)
(* other. While the plugin waits for the person it decides on nothing but a *)
(* turn after the loop guard or a reminder of a stream rule, and callOff() *)
(* ends those. Once the next turn has asked it decides on nothing either.  *)
(* The model lets it decide on any turn in both cases.                     *)
(***************************************************************************)
\* A No belongs to the last turn that is over. The end that is told may be that of an earlier one.
TurnEndIsTold ==
  /\ ended > 0 /\ ~ending.is
  /\ ended' = ended - 1
  /\ ending' = [is |-> TRUE, before |-> interruptions, missed |-> {}]
  /\ IF ended = 1
       THEN /\ awaited' = IF Has("the No at the turn end") THEN Known ELSE awaited
            /\ refused' = FALSE /\ hadToSay' = (hadToSay \/ (refused /\ noted = "last"))
       ELSE /\ refused' = (refused /\ Has("the turn of a No"))
            /\ UNCHANGED <<awaited, hadToSay>>
  /\ UNCHANGED <<interruptions, owed, later, stopped, noted, prompts, firing, claude, counts>>

\* continuationTurnEnd() notes a turn of the plan beside `stopped`, which it has read before. With `update` a stop that
\* came in between stays, and this step changes nothing.
TurnEndNotesTurn ==
  /\ ~Has("the stop beside what is noted")
  /\ stopped /\ <<"stop", "deciding">> \in ending.missed
  /\ stopped' = FALSE
  /\ UNCHANGED <<interruptions, owed, later, no, prompts, hooks, claude, counts>>

TurnEndDoesNothing ==
  /\ ending.is
  /\ ending' = Nothing
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, prompts, ended, firing, claude, counts>>

\* goalTurnEnd() gives the person time, or looks after agents later. Nothing asks whether the person acted meanwhile.
TurnEndArmsTimer ==
  /\ ending.is
  /\ ending' = Nothing
  /\ later' = "armed"
  /\ UNCHANGED <<interruptions, owed, stopped, no, prompts, ended, firing, claude, counts>>

TurnEndStartsTurn ==
  /\ ending.is
  /\ ~stopped
  /\ interruptions = ending.before \/ ~Has("the count at the turn end")
  /\ StartTurn("turnEnd", ending.missed)
  /\ ending' = Nothing
  /\ UNCHANGED <<interruptions, stopped, no, starting, ended, firing, claude, counts>>

(***************************************************************************)
(* The callback of startLater().                                           *)
(***************************************************************************)
\* isOccupied() may be wrong. Beside an agent at work a compaction looks free, and so can a turn that started while the
\* hook on the end of the one before still worked.
TimerAsks ==
  /\ later = "armed" /\ firing.at = "no"
  /\ later' = "firing"
  /\ \E free \in BOOLEAN : firing' = [at |-> "asked", free |-> free, before |-> 0, missed |-> {}]
  /\ UNCHANGED <<interruptions, owed, stopped, no, prompts, ended, ending, claude, counts>>

TimerGoesOn ==
  /\ firing.at = "asked"
  /\ IF later # "firing" /\ Has("the look at the timer")
       THEN firing' = NotFiring /\ UNCHANGED later
     ELSE IF ~firing.free
       THEN firing' = NotFiring /\ later' = "armed"
     ELSE firing' = [firing EXCEPT !.at = "deciding", !.before = interruptions] /\ later' = "none"
  /\ UNCHANGED <<interruptions, owed, stopped, no, prompts, ended, ending, claude, counts>>

\* goalTurn() answers with a turn or with nothing, and with nothing while continuation is off.
TimerDecides ==
  /\ firing.at = "deciding"
  /\ \/ firing' = NotFiring
     \/ ~stopped /\ interruptions = firing.before /\ firing' = [firing EXCEPT !.at = "appending"]
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, prompts, ended, ending, claude, counts>>

TimerSubmits ==
  /\ firing.at = "appending"
  /\ firing' = NotFiring
  /\ IF interruptions = firing.before \/ ~Has("the count after appending")
       THEN StartTurn("timer", firing.missed)
       ELSE UNCHANGED <<later, owed, waiting>>
  /\ UNCHANGED <<interruptions, stopped, no, starting, ended, ending, claude, counts>>

(***************************************************************************)
(* Claude Code takes the next prompt. The person's words go first. Until   *)
(* its turn asks the model, the person can type over that turn already.    *)
(***************************************************************************)
Leaves(from) == starting' = [NoPrompt EXCEPT !.from = from]

TheirPromptLeaves ==
  /\ IsIdle /\ typed
  /\ Leaves("other") /\ typed' = FALSE /\ waited' = FALSE
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, waiting, hooks, turn, compacting, acts, turns, ignored, waits>>

\* The end of a background command, a monitor or an agent starts a turn. The hook hears it and cancels the timer, unless
\* the end of the turn before arms one after that.
WakePromptLeaves ==
  /\ IsIdle /\ ~typed
  /\ Leaves("other") /\ later' \in {"none", later}
  /\ UNCHANGED <<interruptions, owed, stopped, no, waiting, hooks, claude, counts>>

\* sendLate(): a question ran out of time, or a background command still runs. The code also keeps the text back when it
\* knows before that nothing may start. The model lets it come at any time.
LatePromptLeaves ==
  /\ IsIdle /\ ~typed
  /\ Leaves("late")
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, waiting, hooks, claude, counts>>

\* noteStep(): the first request of a turn shows that the turn before is over, also while Claude Code has not told of its end.
KnownAtStart == IF Has("the No whose end is not told") THEN Known ELSE awaited
\* takeTyped(): it holds or follows from what the person typed over the turn before, but not what they typed over this one.
IsUnread == noted = "next" /\ Has("the words before the first request")
TurnStarts(what) ==
  /\ turn' = what /\ turns' = turns + 1 /\ refused' = FALSE
  /\ noted' = (IF IsUnread THEN "last" ELSE "nothing") /\ hadToSay' = (hadToSay /\ IsUnread)
\* callOff() ends the turn before that. It is over at once and asks the model nothing.
TurnIsCalledOff ==
  /\ noted' = (IF noted = "next" THEN "last" ELSE noted)
  /\ ignored' = ignored \cup (IF starting.words THEN {<<"person", "words", "lost">>} ELSE {})
  /\ UNCHANGED <<turn, turns, refused, hadToSay>>
\* It does not end one with words of the person in it, which counts as theirs from then on.
IsTheirs == starting.words /\ Has("the words that a compaction took in")

\* A turn that no prompt of the plugin begins.
OtherTurnStarts ==
  /\ starting.from = "other" /\ turns < MaxTurns
  /\ TurnStarts("other") /\ starting' = NoPrompt /\ awaited' = KnownAtStart
  /\ UNCHANGED <<interruptions, owed, later, stopped, waiting, hooks, compacting, typed, acts, ignored, waits, waited>>

\* The hook does not hear /compact.
CompactingStarts ==
  /\ IsIdle /\ ~typed /\ turns < MaxTurns
  /\ compacting' = TRUE /\ turns' = turns + 1
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, prompts, hooks, turn, typed, acts, ignored, waits, waited>>

CompactingEnds ==
  /\ compacting
  /\ compacting' = FALSE
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, prompts, hooks, turn, typed, counts>>

\* ownTurn(), as a prompt that a hook sent leaves the queue: it passes with the turn that is owed, or it is dropped.
\* A timer that the prompt cancelled starts again when the prompt is dropped. Beside an answer that waits it is not
\* dropped. It then says that it gave way, and callOff() would end its turn.
HookHearsOwnPrompt ==
  /\ IsIdle /\ ~typed /\ waiting.from = "turnEnd"
  /\ LET passes == owed \/ ~Has("the look at what is owed")
     IN /\ starting' = IF passes THEN waiting ELSE NoPrompt
        /\ later' = IF passes THEN "none" ELSE later
  /\ waiting' = NoPrompt /\ owed' = FALSE
  /\ UNCHANGED <<interruptions, stopped, no, hooks, claude, counts>>

\* The plugin's own hook on `prompt.submit` never hears a prompt that a timer sent. startTurn() learns that it is in.
TimerPromptIsIn ==
  /\ IsIdle /\ ~typed /\ waiting.from = "timer"
  /\ starting' = waiting /\ waiting' = NoPrompt
  /\ UNCHANGED <<interruptions, owed, later, stopped, no, hooks, claude, counts>>

\* mayStart() in callOff(), and for the properties whether the person has to say first how to go on.
IsHeldBack == Has("the wait at the start") /\ (stopped \/ KnownAtStart)
Held(from) == IF waits # {} THEN {<<from, "wait", "held">>} ELSE {}

\* callOff() compares the count once more, in the hook on `turn.step` before the first request. The hook on `turn.complete`
\* lets nothing follow from a turn that it ends.
AutomaticTurnStarts ==
  /\ starting.from \in {"turnEnd", "timer"} /\ turns < MaxTurns
  /\ IF IsTheirs
       THEN TurnStarts("other") /\ UNCHANGED ignored
     ELSE IF IsHeldBack \/ (interruptions # starting.before /\ Has("the count at the start"))
       THEN TurnIsCalledOff
       ELSE /\ TurnStarts(starting.from)
            /\ ignored' = ignored \cup {<<starting.from, one[1], one[2]>> : one \in starting.missed} \cup Held(starting.from)
  /\ starting' = NoPrompt /\ awaited' = KnownAtStart
  /\ UNCHANGED <<interruptions, owed, later, stopped, waiting, hooks, compacting, typed, acts, waits, waited>>

\* The text of sendLate() is news and no decision, so callOff() asks only whether anything may start.
LateTurnStarts ==
  /\ starting.from = "late" /\ turns < MaxTurns
  /\ IF IsTheirs
       THEN TurnStarts("other") /\ UNCHANGED ignored
     ELSE IF IsHeldBack
       THEN TurnIsCalledOff
       ELSE /\ TurnStarts("late")
            /\ ignored' = ignored \cup Held("late")
  /\ starting' = NoPrompt /\ awaited' = KnownAtStart
  /\ UNCHANGED <<interruptions, owed, later, stopped, waiting, hooks, compacting, typed, acts, waits, waited>>

Next ==
  \/ PersonStops \/ PersonWrites \/ PersonTakesBack \/ PersonResumes \/ PersonSaysNo \/ PersonPressesEsc
  \/ RequestTakesIn \/ CompactionTakesIn \/ TurnEnds \/ TurnEndIsTold \/ TurnEndNotesTurn \/ TurnEndDoesNothing \/ TurnEndArmsTimer \/ TurnEndStartsTurn
  \/ TimerAsks \/ TimerGoesOn \/ TimerDecides \/ TimerSubmits
  \/ CompactingStarts \/ CompactingEnds
  \/ TheirPromptLeaves \/ WakePromptLeaves \/ LatePromptLeaves \/ HookHearsOwnPrompt \/ TimerPromptIsIn
  \/ OtherTurnStarts \/ LateTurnStarts \/ AutomaticTurnStarts

Spec == Init /\ [][Next]_vars

(***************************************************************************)
(* The promise of turns.ts: "A turn decided before the last time must not  *)
(* start." It is split by how far the turn was when the person acted, so   *)
(* that each way to break it shows by itself.                              *)
(***************************************************************************)
Heeds(act, stage, from) == \A one \in ignored : ~(one[1] \in from /\ one[2] \in act /\ one[3] = stage)
Off == {"stop", "esc", "write"}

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

\* After a stop or a No nothing starts by itself, neither a turn nor the text of a timer, until the person says how to go
\* on. A turn that begins on its own in between, such as one with the result of an agent, changes nothing about that.
WaitIsKept == \A one \in ignored : one[2] # "wait"

\* What the person types gets an answer, also when a compaction lets it into an automatic turn.
WordsAreAnswered == \A one \in ignored : one[2] # "words"

\* Not promises. All must break, or the model starts no automatic turns and the rest holds for nothing.
NeverFromATurnEnd == turn # "turnEnd"
NeverFromATimer == turn # "timer"
NeverFromALateText == turn # "late"
=============================================================================
