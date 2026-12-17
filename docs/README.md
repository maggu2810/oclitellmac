# Documentation Index

This directory contains comprehensive documentation for the oclitellmac plugin.

## User Guides

### [INSTALL.md](INSTALL.md)
Step-by-step installation guide (package and local `dist/` registration) and verification. Covers plugin registration, configuration file setup, verification steps, and platform-specific paths.

### [CONFIGURATION.md](CONFIGURATION.md)
Complete configuration reference for the server plugin. Includes endpoint configuration, global options, model category filtering, and advanced configuration examples.

### [BUILTIN-LITELLM-COMPARISON.md](BUILTIN-LITELLM-COMPARISON.md)
Comparison with OpenCode's built-in LiteLLM provider (v2.6+), with the compared versions and commits: when to use which, and how to use both with `registerModels: false` for the budget sidebar.

### [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
Common issues and solutions for server plugin loading, TUI display, budget tracking, endpoint connectivity, and model availability.

## Reference Documentation

### [PATH-STRATEGY.md](PATH-STRATEGY.md)
Rationale for XDG Base Directory Specification usage and Unix-style paths across all platforms. Explains path management strategy and alternative approaches considered.

## Development Documentation

### [DEVELOPMENT.md](DEVELOPMENT.md)
Development guide covering build process, dependency management, import conventions, type checking, and testing procedures.

### [PUBLISH.md](PUBLISH.md)
Step-by-step guide for publishing the plugin to npm registry, including versioning, building, verification, and troubleshooting.

### [Known Issues](KNOWN-ISSUES.md)
Open problems and possible fixes.

### Server Plugin Technical Documentation

- [../server/README.md](../server/README.md) — Server plugin implementation details, field mapping, and LiteLLM API integration
- [../server/ARCHITECTURE.md](../server/ARCHITECTURE.md) — Modular pipeline architecture (fetch → categorize → map → build → filter)
- [../server/IMPLEMENTATION.md](../server/IMPLEMENTATION.md) — Implementation details and technical summary
- [../server/VERIFICATION.md](../server/VERIFICATION.md) — Testing checklist and verification steps

### TUI Plugin Technical Documentation

- [../tui/README.md](../tui/README.md) — TUI plugin architecture, component structure, file watching, and signal management

## Agent Instructions

### [docu-handling.md](docu-handling.md)
Instructions for regenerating the root README.md for npm publication. Defines what content to include/exclude and how to maintain documentation structure.

### [agents-file-conventions.md](agents-file-conventions.md)
Conventions for AGENTS.md files and cost optimization strategies when working with AI assistants.

### [opencode-plugin-cli.md](opencode-plugin-cli.md)
Canonical reference for the OpenCode v2 plugin CLI, spec formats, config files (`opencode.jsonc`, `cli.json`) and local-path rules.
