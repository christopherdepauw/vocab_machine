# Vocab Machine

A tool for learning Norwegian at C1 level. It ranks a list of 2,500+ words and phrases by how much each is worth learning, then turns them into finished Anki flashcards with example sentences, grammar notes and native-sounding audio.

I built it to prepare for the Norskprøven C1 exam, and use it daily.

![The word list](docs/screenshots/word-list.png)
*The word list, ranked by learning priority. Each column is one of the features Claude scores; the tags flag grammar words (S), interference with English (I3), modal particles (mp) and opaque idioms (Op).*

## What it does

**Ranks what to learn first.** Claude scores every item on twelve language features: how common it is, how essential to understanding a text, how easily it is confused with English, what register it belongs to, and more. A weighted formula turns these into one priority score, so the most useful words come first.

**Makes the flashcards.** For each selected item the app writes a full card: definition, example sentences, collocations, register notes and a cloze version. A second, cheaper AI pass checks every card for errors before export. ElevenLabs then reads the Norwegian aloud, and the audio files go straight into Anki.

**Sends each card to the right model.** Hard items (idioms whose meaning can't be guessed from the words, false friends, modal particles) go to the strongest model. Plain items go to a faster, cheaper one. Redesigning this routing cut the cost of carding the full list from about $116 to $33 without lowering quality where it matters.

**Keeps the list clean.**
- Finds duplicates across inflections and word order with a Norwegian stemmer and similarity scoring, all locally with no API cost.
- Audits phrases for authenticity, catching expressions that sound plausible but aren't real Norwegian. A pass over 2,580 archived phrases found 23 problems.

**Watches its own costs and health.**
- Shows the exact cost of every run, and an estimate before you start one.
- Caches generated cards so re-exports cost nothing.
- Runs a self-check on every load that shows a red warning if a core rule breaks.
- Has 28 regression tests that run against the real app code.

![Duplicate detection](docs/screenshots/duplicates.png)
*Duplicate detection: a Norwegian stemmer groups inflected forms, reorderings and phrases contained in longer ones, with the reason and match strength for each group.*

## How it was built

The decisions behind it, with dates and measured results, are in [docs/HISTORY.md](docs/HISTORY.md).

## Built with

- Node.js and Express for a small local server that keeps the API keys off the page.
- Plain HTML, CSS and JavaScript in a single file, with no build step.
- The Claude API for scoring, card writing and checking.
- The ElevenLabs API for speech.
- Developed with Claude Code.

## Run it

```bash
npm install
cp .env.example .env    # add your own Anthropic and ElevenLabs keys
npm run dev             # then open http://localhost:3001
node test.cjs           # run the tests
```

The server only accepts requests from your own machine.
