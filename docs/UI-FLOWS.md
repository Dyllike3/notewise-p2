# NoteWise — UI Flow / Wireframe (MVP)

## Main Project Workspace (desktop concept)
```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ NoteWise                        AI Coding Class                 [Account]     │
├─────────────────┬────────────────────────────────┬────────────────────────────┤
│ My Projects     │ Records                        │ Quick Capture              │
│ > AI Coding     │ [All] [Ideas] [Questions] ...  │ Paste notes or ideas...    │
│   Portfolio     │ Search [__________________]     │                            │
│                 │                                │ Type Hint: [Auto Detect v] │
│ + New Project   │ Reference · Unknown Topic      │ Mode: ( ) Prefer ( ) Lock  │
│                 │ Context, tools, memory ...      │                            │
│                 │ [Re-evaluate] [Edit]            │ [Organize with AI]         │
│                 │                                │                            │
│                 │ Idea · Agent Design            │ Original capture history   │
│                 │ Maybe implement a tool ...     │ [View previous inputs]     │
└─────────────────┴────────────────────────────────┴────────────────────────────┘
```

## Review Before Save
```text
Capture saved  ✓  | AI suggestions are NOT in the Workspace yet

Suggested Item 1 of 2
  Source: "Maybe add a custom tool ..."
  Title:  [Possible custom tool]
  Type:   [Idea v]         Topic: [Agent Design]
  Body:   [Maybe add a custom tool to the agent.]
  [Accept] [Reject]

Suggested Item 2 of 2
  Source: "We decided to use PostgreSQL."
  Title:  [Use PostgreSQL]
  Type:   [Decision v]     Topic: [Architecture]
  Body:   [...]
  [Accept] [Reject]

[Save Accepted Items]  [Keep Raw Capture Only]
```

## Re-evaluate dialog
```text
Current: Reference · Unknown Topic
Source: "Context, tool calling, session memory, harness design..."
New relevant context: 3 approved Records from same Project

AI Suggestion: Reference · Agent Harness
Why: New entries describe tools and context as agent harness components.
[Accept Change] [Keep Existing]
```

## Mobile
Stack navigation, record list and Quick Capture vertically. No horizontal scrolling. Do not require drag/drop.

## Main navigation
- Projects Dashboard
- One Workspace: Records / Captures
- Review Screen
- Account Sign-out
- API Docs (from README)

## Core microcopy
- "Your original text was saved. Review AI suggestions before adding them to the Workspace."
- "No suggestions found. You can keep the capture or create a record manually."
- "This type is locked. AI will not change it."
- "There is not enough context to recommend a new topic."
- "AI is unavailable. Your capture is safe. Try again."
