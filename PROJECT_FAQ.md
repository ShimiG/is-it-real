# Is It Real? Project FAQ

## Overview

Is It Real? is a free, open-source (Apache-2.0) tool that checks the page in front of the user for scam warning signs and for AI-generated text, pictures and video. It is built for people who can be fooled by AI-driven scams, especially older adults, so results use plain language, large text and show the scam risk first.

Decisions are made by algorithms, not by a language model: Content Credentials (C2PA) provenance, file metadata, site AI labels, writing statistics, fixed scam rules and two small image models. Results use four outcomes (Made with AI, Likely made with AI, No clear signs, Not checked) and never claim that something is "human" or "real". All analysis runs on the user's device.

Is It Real? ships in two forms: a Claude Code plugin, which provides a local MCP server and a "check this page" skill, and a standalone Chromium browser extension (Manifest V3) with a side panel. Both use the same detection core.

The main stack is TypeScript on Node.js 22 in a pnpm monorepo. It uses ONNX Runtime (onnxruntime-node and onnxruntime-web) for the models, the official C2PA libraries, sharp for image decoding, ffmpeg for video frames, the Model Context Protocol SDK, Vitest and Playwright for tests, and a Python parity check in the evaluation harness.

## Status

Is It Real? is in active development; the repository describes milestone M6 as built. Version numbers in the package files are 0.5.10 for the Claude plugin, 0.1.12 for the browser extension and 0.8.9-m6 for the detection engine. The repository has no release tags, no GitHub releases and no CHANGELOG file. There is no downloadable release, and the repository contains no deployment configuration or hosted version. The extension README says it is installed from the repository for now. The repository is public. According to the project plan, the next steps are a try-out with three to five older users and a launch milestone (M7) that has not started.

A user can run Is It Real? in two ways. For the Claude plugin, run `/plugin marketplace add ShimiG/is-it-real` and `/plugin install is-it-real@is-it-real` in Claude Code (this needs Node.js 22 or newer and npm). For the browser extension, run `pnpm install` and `pnpm --filter @isitreal/extension build`, then load `apps/extension/dist` as an unpacked extension in Chrome or another Chromium browser (version 120 or newer).

A GitHub Actions workflow (`.github/workflows/ci.yml`) runs lint, formatting, type checks, unit and browser tests, the evaluation and a build check on every push to `main` and on pull requests.

## External services and integrations

Is It Real? does all analysis on the user's device and contacts only the following:

- **The page's own media hosts:** the pictures and video files of the page being checked are fetched again from their own addresses, without cookies. Required for picture and video checks.
- **Hugging Face:** a one-time download of two model files (the picture model and the photo-gate encoder), pinned to a version and verified by checksum. Optional; the plugin skips it with `ISITREAL_NO_IMAGE_MODEL=1`, and the extension downloads only when the user turns on the picture check.
- **npm registry (plugin only):** on first use the plugin installs the C2PA library, onnxruntime-node, sharp and, if no ffmpeg is present, ffmpeg-static. Optional; `ISITREAL_NO_INSTALL=1` turns it off.
- **Claude Code and Claude in Chrome (plugin only):** Claude collects the page, calls the tools and explains results. Claude does not decide results.
- **MCP server exposed:** the plugin runs its own local MCP server (stdio) with the tools `check_page`, `check_text`, `check_image` and `check_video`.
- **Local GPT-2 model:** optional experimental text check, loaded only from a local file path (`ISITREAL_GPT2_MODEL`).
- **Evaluation harness (development only):** downloads public datasets at evaluation time.

Is It Real? does not connect to any external MCP servers, uses no cloud detection APIs, no accounts, no telemetry or statistics, no domain-age or reverse-image lookups, and loads no remote code.

## How AI was used in development

Is It Real? was built with AI assistance at every stage, under my direction. I started with research, using AI to explore possible approaches and tools. Based on that research I chose the build path and designed a roadmap and phased build plan together with AI. I first wanted a robust, free base that works regardless of internet access and model availability; I plan to add an optional AI model later for more accurate results, but the option without AI stays important for people who are wary of AI, which can include the older people this project aims to protect from scams. Development started only after I approved the plan. Claude Code then generated the code phase by phase, with each phase broken into many small parts so every change stayed small and reviewable. Throughout development I directed the work and tested each change manually. I configured Claude Code to always explain the reasoning behind every change, and I read its full explanation for each one. I never paste API keys, tokens or other secrets into any AI tool, and the code I work on with AI contains no credentials.

## Known limitations

Is It Real? documents these limitations in its README files, EVAL.md and project notes:

- Results are not 100% accurate; a disclaimer says to treat them as a hint, not proof.
- The scam test messages were written for the project by the same author as the rules; real reported scam messages are missing. The scam rules have not been measured on real web pages.
- The text check is weak against current AI models (13 of 100 texts from a 2026 model caught). It refuses texts under about 110 words and non-English text.
- Pictures and videos re-shared through chat or social apps usually lose their labels, and free generators often add none. Drawings, screenshots and pictures with added text are not judged by the picture model.
- The video check is experimental: about half of AI video files are recognised, one in seven re-shared copies and one in twelve when watched on a video site. Face-swap deepfakes are not detected.
- Platform AI labels are recognised only in English, plus Meta's labels in Hebrew. The user interface is English only.
- Not done yet: a try-out with older users, testing on real graphics cards (models run on the processor; WebGPU gave wrong numbers on a software GPU) and Firefox support.
- What a page says about an item (captions, tags, file names) is used as a hint, but there is no test set for it yet.
