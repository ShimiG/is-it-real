# Is It Real?

A free, open-source, on-device detector for AI-generated text, images and video, built to help people (especially older adults) spot AI-driven scams.

> **Disclaimer:** Is It Real? works by algorithms: fixed rules and measurements. It is not 100% accurate. It can miss things and it can be wrong, so treat a result as a hint, not as proof.

**Status:** M6 built: a Claude plugin (v0.5) and a standalone browser extension (v0.1) that check pages, messages, pictures and video for scam warning signs and AI-generated content, on your computer. What they catch and miss: [EVAL.md](EVAL.md). Roadmap: [PLAN.md](PLAN.md).

- **Algorithms first:** provenance (C2PA), metadata, statistics and signal processing. LLMs are used only to explain results, never to decide them.
- **Private:** everything runs locally. No accounts, no uploads, no tracking.
- **Honest:** four outcomes (_Made with AI_, _Likely made with AI_, _No clear signs_, _Not checked_). It never claims something is "human" or "real".

## Try it (Claude plugin)

In Claude Code:

```
/plugin marketplace add ShimiG/is-it-real
```

```
/plugin install is-it-real@is-it-real
```

Then start Claude Code with Claude in Chrome (`claude --chrome`), open a page, and ask "Is this page a scam?" or "Was this picture made with AI?". Details: [plugin/README.md](plugin/README.md).

## Try it (browser extension)

```bash
pnpm install
```

```bash
pnpm --filter @isitreal/extension build
```

In Chrome: `chrome://extensions`, switch on Developer mode, "Load unpacked", choose `apps/extension/dist`. Then open a page, press the Is It Real? button and "Check this page". Details: [apps/extension/README.md](apps/extension/README.md).

## Architecture

The Claude plugin and the browser extension are two ways into the same detection core, `packages/core`. Each one collects the content and supplies the parts that depend on where it runs (reading signatures, decoding files, running the models). The core holds the rules, the cut-offs and the wording, so both follow the same rules and use the same words.

```mermaid
flowchart TB
  accTitle: How the Claude plugin and the browser extension share one core
  accDescr: The Claude plugin passes content to a local MCP server and the extension passes it to a hidden engine page. Both call packages/core, which decides the outcome and writes the explanation. Claude only explains the finished result.

  subgraph plugin["Claude plugin (plugin)"]
    claude["Claude with the check-this-page skill<br/>collects the content, explains the result"]
    server["Local MCP server (packages/mcp-server)<br/>check_page, check_text, check_image, check_video<br/>loads the files, runs the checks"]
    nodeparts["Parts for Node<br/>c2pa-node, image-node, video-node, lm-node"]
  end

  subgraph extension["Browser extension (apps/extension)"]
    reader["Page reader<br/>only reads the page"]
    panel["Side panel<br/>shows the result"]
    engine["Hidden engine page<br/>loads the files, runs the checks"]
    webparts["Parts for the browser<br/>signature reader and models in WebAssembly,<br/>picture and video decoding"]
    worker["Background worker<br/>quiet mark on the toolbar button"]
  end

  core["Shared detection core (packages/core)<br/>scam rules, AI checks, outcome rules, plain-language reasons"]

  claude -- "content" --> server
  server -- "finished result" --> claude
  nodeparts --> server
  server <-- "content in, outcome and reasons out" --> core

  reader -- "page content" --> panel
  panel -- "content" --> engine
  engine -- "finished result" --> panel
  webparts --> engine
  reader -- "text, links, site labels" --> worker
  engine <-- "content in, outcome and reasons out" --> core
  worker <-- "scam rules and site AI labels only" --> core
```

**Algorithms decide, Claude only explains.** In the plugin, Claude gathers the content and puts the finished result into plain words; it never sets or changes an outcome. The extension uses no chat model at all: its sentences come from templates in the core ([ADR-0001](docs/decisions/0001-algorithms-decide-llms-explain.md)).

### From content to outcome

Every checked item (a text, a picture, a video, or a label the site shows) gets one of four outcomes. Scam risk is a separate answer about the page or message, and it is shown first.

```mermaid
flowchart TB
  accTitle: How a page, message, picture or video becomes one of four outcomes
  accDescr: Text and links go through scam rules, which give a separate scam risk. Text, pictures and videos are checked for declarations, the page's own words and measurements. Fixed rules then give one of four outcomes, which are Made with AI, Likely made with AI, No clear signs, and Not checked.

  page["Page"]
  message["Message"]
  text["Text and links"]
  media["Picture or video"]
  sitelabel["AI label the site shows"]

  page --> text
  page --> media
  page --> sitelabel
  message --> text

  text --> scam["Scam rules"]
  scam --> risk(["Scam risk, shown first:<br/>high, medium, low or none"])

  text --> textcheck["Text measurement<br/>writing statistics; in the plugin, optionally<br/>word probabilities from a small local model"]
  media --> filecheck["What the file declares<br/>Content Credentials, metadata"]
  media --> words["What the page says about the item<br/>caption, tags, file name"]
  media --> mediacheck["Picture or video-frame measurement<br/>photo gate, then picture model;<br/>skipped if AI is already declared"]

  filecheck --> rules
  sitelabel --> rules
  words --> rules
  textcheck --> rules
  mediacheck --> rules

  rules["Outcome rules (packages/core/src/outcome.ts)<br/>asked in this order"]
  declared{"Does the file or the site<br/>declare AI?"}
  said{"Does the page itself say<br/>the item is AI-made?"}
  measured{"Is there a measured score?"}
  cutoff{"Is the score at or above<br/>the cut-off?"}
  looked{"Were labels checked, and<br/>no other check refused?"}

  made(["Made with AI"])
  likely(["Likely made with AI"])
  noclear(["No clear signs"])
  notchecked(["Not checked"])

  rules --> declared
  declared -- "yes" --> made
  declared -- "no" --> said
  said -- "yes" --> likely
  said -- "no" --> measured
  measured -- "yes" --> cutoff
  measured -- "no" --> looked
  cutoff -- "yes" --> likely
  cutoff -- "no" --> noclear
  looked -- "yes" --> noclear
  looked -- "no" --> notchecked
```

- The models only measure: each gives a number, and the core compares it with a cut-off set so that at most about 1% of comparable content not made with AI is flagged ([ADR-0006](docs/decisions/0006-conformal-thresholds.md)).
- _No clear signs_ means only that nothing was found. _Not checked_ covers text that is too short or not in English, files that cannot be read, and drawings or animation that the picture model cannot judge. No outcome says that something is "human" or "real" ([ADR-0002](docs/decisions/0002-four-outcomes-never-human.md)).

## Repository

| Path                       | What                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `packages/core`            | Detection core: contracts, outcome rules, plain-language reasons, provenance sniffers, platform-label matcher        |
| `packages/c2pa-node`       | Reads and validates Content Credentials (C2PA) with the official library                                             |
| `packages/image-node`      | Decodes images (sharp) and runs the picture model and photo gate (ONNX Runtime) in Node                              |
| `packages/video-node`      | Reads raw frames from video files with ffmpeg, run as a separate, restricted program                                 |
| `packages/mcp-server`      | MCP server with the `check_page`, `check_text`, `check_image` and `check_video` tools (bundled into `plugin/server`) |
| `apps/extension`           | The standalone browser extension: side panel, page reader, the same core, models run in the browser                  |
| `plugin`                   | The Claude plugin: server bundle, "check this page" skill, manifest                                                  |
| `packages/lm-node`         | Runs the local language model (GPT-2, ONNX Runtime) in Node                                                          |
| `eval`                     | Evaluation harness, datasets, the committed feature table and the Python parity check                                |
| `spikes/provenance-census` | Dev extension measuring how often AI labels and provenance markers appear while browsing                             |
| `docs/decisions`           | Decision records (ADRs)                                                                                              |
| `docs/spikes`              | M0 spike reports                                                                                                     |
| `docs/research`            | Background research                                                                                                  |

## Development

```bash
pnpm install
```

```bash
pnpm check
```

More in [CONTRIBUTING.md](CONTRIBUTING.md).

## Background

- Research: [docs/research/ai-content-forensics-report.md](docs/research/ai-content-forensics-report.md)
- First planning chat (handoff notes): [docs/history/2026-11-07-first-planning-chat.md](docs/history/2026-11-07-first-planning-chat.md)

## License

Apache-2.0. See [LICENSE](LICENSE).
