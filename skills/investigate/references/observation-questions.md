# Observation questions by situation

When choosing what to look at in code, read only the rows that match this question. The principles are lenses for observing today's structure; do not make the structural change a principle recommends here.

| Situation | Principles to consult | What to check in today's structure |
|---|---|---|
| Data and state are central | Foundational Thinking, Model the Domain | What one item is, who owns and changes the state, when its life ends, where the rules are expressed |
| Several jobs run at once, or results arrive late | Foundational Thinking, Separate Before Serializing Shared State | What is really shared and changed, how jobs are told apart, where results go after cancellation or exit |
| Outside input, communication, failure handling | Boundary Discipline | The real system boundary, where checks, conversions and error passing happen, the guarantees each part relies on |
| The flow is long or hard to explain | Minimize Reader Load | The steps to the result, hidden state, what each part is responsible for |
| Slow, or the data grows | Explain the Number | Measured values and what limits the speed, I/O and queries inside loops (N+1 query), data structure complexity, caches and invalidation |
| User input, permissions, or secrets pass through | Boundary Discipline | Where input is checked, where permission is checked (who can see what), whether secrets end up in code or logs |
| Answering whether it works, or ending the investigation | Prove It Works | The flow read in code vs the range actually run, real values and results, conditions not yet checked |

Do not force what you observe into a principle's ideal structure. One shared store can still keep each job's data apart; many layers can each remove real complexity.
