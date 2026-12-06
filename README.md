# 🦞 ClawOps — AI-Powered DevOps Monitoring

> Intelligent cloud infrastructure monitoring powered by NanoClaw, delivering real-time insights and actionable alerts directly to your Slack channel.

***

## Overview

ClawOps is an AI-driven DevOps monitoring system built on top of [NanoClaw](https://nanoclaw.dev) — an open-source personal AI agent runtime. It continuously watches your cloud infrastructure, understands what it sees, and communicates with your development team through Slack in plain, human language.

Rather than just forwarding raw metrics or threshold breach alerts, ClawOps uses AI to **correlate signals, reason about anomalies, and suggest — or take — appropriate action**. Think of it as giving your infrastructure a voice, and your team a way to talk back to it.

***

## 🌱 Sustainability & Green Computing

Cloud infrastructure is one of the fastest-growing contributors to global carbon emissions. Studies estimate that **up to 30% of cloud servers are idle or significantly underutilised** at any given time — consuming power without delivering value.

ClawOps directly addresses this by applying AI-driven observability to infrastructure efficiency:

- **Detects idle and underutilised servers** — identifies instances running below meaningful CPU/memory thresholds over sustained periods
- **Recommends or auto-executes green actions** — suggests stopping, pausing, or right-sizing instances to eliminate wasteful compute
- **Estimates carbon impact** — maps server utilisation to estimated energy consumption and CO₂ output using regional grid carbon intensity (e.g. UAE grid: ~0.4 kg CO₂/kWh)
- **Tracks sustainability over time** — leverages NanoClaw's persistent memory to surface trends like "this server has been under 5% CPU for 3 days"

### Carbon Footprint Estimation (Planned)

ClawOps will expose a sustainability summary per instance:

```
Instance:     prod-worker-3
Avg CPU:      4.2% (last 72h)
Est. Power:   ~9W attributable draw
Est. CO₂:     ~0.26 kg over 72h  (0.65 kWh x 0.4 kg/kWh, UAE grid)
Recommendation: STOP instance — save ~0.26 kg CO₂ and ~$12/month
```

This aligns directly with **UAE Net Zero 2050** goals, enabling enterprises and developers to make infrastructure decisions that are not just operationally sound, but environmentally responsible.

***

## Purpose

Modern DevOps teams are drowning in monitoring noise. Dashboards go unread, alerts get ignored, and by the time a real incident surfaces it's already causing damage. ClawOps exists to fix this by sitting between your cloud infrastructure and your team, acting as an intelligent intermediary that:

- Understands the *context* behind metrics, not just the numbers
- Knows the difference between a traffic spike and a memory leak
- Speaks to engineers in plain language through the tools they already use
- Can take low-risk remediation actions automatically, and ask for approval on high-risk ones
- **Flags environmentally wasteful compute and recommends greener alternatives**

***

## Goals

**Short-term (Prototype)**
- Monitor one or more compute instances via your cloud provider's native metrics API
- Deliver periodic health summaries to a designated Slack channel
- Detect and immediately alert on anomalous behaviour (CPU spikes, memory pressure, network saturation, etc.)
- Allow basic remediation commands to be issued directly from Slack
- **Identify idle/underutilised servers and surface green action recommendations**

**Medium-term**
- Support multiple instances and instance groups across providers
- Build memory of each instance's "normal" behaviour over time
- Enable natural language queries from Slack ("what happened to prod-server-2 last night?")
- Expand action coverage (scaling, log fetching, service restarts)
- **Per-instance carbon footprint tracking and sustainability dashboard**

**Long-term**
- Multi-region and multi-account support across cloud providers
- Support for managed databases, containers, serverless functions, and other cloud-native services
- Customisable alerting profiles per team or environment
- Incident timeline generation and post-mortem assistance
- **Organisation-wide carbon reporting and Net Zero progress tracking**

***

## How It Works

The system is composed of three layers that work together continuously:

### 1. Data Collection — Cloud Provider SDK

A custom NanoClaw skill written in TypeScript uses your **cloud provider's SDK** to pull live metrics and instance state. This includes CPU utilisation, memory, disk I/O, network throughput, and instance health status.

ClawOps ships with adapters for major cloud providers out of the box, and the provider interface is designed to be extensible — so adding support for a new platform is straightforward.

The skill is invoked on a schedule (heartbeat) and also on-demand when commands arrive from Slack.

**Currently supported providers:**
- AWS (EC2 + CloudWatch)
- GCP (Compute Engine + Cloud Monitoring) *(planned)*
- Azure (Virtual Machines + Azure Monitor) *(planned)*

### 2. AI Analysis — NanoClaw Agent

NanoClaw acts as the brain of the system. It receives the raw metrics from the skill, reasons over them using its underlying AI model, and produces a human-readable diagnosis. Because NanoClaw has **persistent memory**, it builds context over time — it can recognise that a server behaves differently on weekends, or that a particular instance has been gradually degrading over several days.

NanoClaw decides whether the current state is:
- **Normal** → send a routine periodic summary to Slack
- **Unusual** → send an immediate alert with an explanation and suggested action
- **Critical** → send an urgent alert and either auto-remediate (low-risk) or request human approval (high-risk)
- **Idle / Wasteful** → send a green recommendation to stop or right-size the instance, with estimated CO₂ and cost savings

### 3. Action & Communication — Slack (Two-Way)

Slack serves as both the **notification surface and the command interface**. The team receives AI-generated updates in a dedicated channel and can respond directly:

- Approve or reject a proposed action via Slack buttons
- Issue commands in natural language ("restart the web server on prod-1")
- Ask questions about instance history or current state
- Configure monitoring preferences on the fly
- **Review sustainability recommendations and approve green actions**

**Low-risk actions** (e.g. restarting a non-critical service, fetching logs) are executed automatically by NanoClaw without human approval. **High-risk actions** (e.g. terminating an instance, scaling down a cluster) are always presented to the team first with a clear explanation before anything is executed.

***

## Architecture Diagram

```
┌─────────────────────────────────┐
│       Cloud Infrastructure       │
│  Compute · Managed Services      │
│  AWS · GCP · Azure · and more    │
└──────────────┬──────────────────┘
               │  Cloud Provider SDK (TypeScript)
               ▼
┌─────────────────────────────────┐
│       ClawOps Skill              │
│  Fetches metrics & instance data │
│  Detects threshold breaches      │
│  Estimates carbon footprint      │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│         NanoClaw Agent           │
│  AI analysis & reasoning         │
│  Persistent memory per instance  │
│  Scheduled heartbeats            │
│  Action decision engine          │
│  Green compute recommendations   │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│           Slack Channel          │
│  ← Periodic summaries            │
│  ← Anomaly alerts                │
│  ← Action approval requests      │
│  ← 🌱 Green action suggestions   │
│  → Commands from dev team        │
│  → Approve / Reject buttons      │
└─────────────────────────────────┘
```

***

## Tech Stack

| Layer | Technology |
|---|---|
| AI Agent Runtime | [NanoClaw](https://nanoclaw.dev) |
| Cloud Metrics & Control | Cloud Provider SDK (pluggable) |
| Language | TypeScript |
| Communication | Slack (via NanoClaw's native Slack integration) |
| Infrastructure Setup | Terraform (IAM / permissions, metric alarms) |
| Package Manager | Yarn 4 |

***

## Action Classification

| Action | Risk Level | Behaviour |
|---|---|---|
| Fetch logs | Low | Auto-execute |
| Restart a service | Low | Auto-execute |
| Reboot an instance | Medium | Auto-execute with notification |
| Scale up | High | Requires Slack approval |
| Scale down | High | Requires Slack approval |
| Terminate instance | Critical | Requires Slack approval + confirmation |
| Stop idle instance (green) | Medium | Auto-execute with notification + CO₂ saved estimate |

***

## Evaluation Results

Measured on 6 December 2026 on AWS EC2 (ap-south-1). The approval broker ran on a t3.large, and a t3.micro served as the target instance. Every approval was a real Auth0 Guardian push answered on a phone. The raw data is in [`results/`](results/), and the interactive version, with hover values and table views, is [`results/report.html`](results/report.html).

![Headline numbers](results/charts/0-headline-numbers.png)

### Latency: where the time goes

There were 20 phone-approved requests. The machine steps take about half a second; the rest of the time is the person approving.

![Machine time breakdown](results/charts/1-machine-time-breakdown.png)

### Comparison with an existing approach: a standing-role agent

The baseline is a conventional automation agent. It holds a permanent elevated credential and calls EC2 directly, with no human in the loop. We ran 30 DryRun calls.

![ClawOps vs standing-role agent](results/charts/2-clawops-vs-baseline.png)

![Human approval times](results/charts/3-approval-times.png)

### High-resource-usage warning

Before a stop, reboot or terminate, the broker reads the instance's CPU, memory and network usage from CloudWatch. If any of them is above its threshold, the approver gets a second push with the warning *"Resource usage of node high - potentially critical workload may be running"* and has to confirm again. The busy instance was loaded with `stress-ng`.

![High-usage warning results](results/charts/4-high-usage-warning.png)

### Throughput

These numbers come from a separate broker running in load-test mode, where Auth0, CloudWatch and STS are replaced by instant stand-ins. Up to 100 clients sent requests at once, 20 seconds per level. Switching the broker's SQLite ledger to WAL mode raised the full pipeline from about 24 to about 1,200 requests/s.

![Throughput](results/charts/5-throughput.png)

### Security

The first eight attempts are requests a compromised agent might send; the broker refuses all of them before any phone push. In the last two, the agent tries to skip the broker with its own AWS credentials, and AWS IAM refuses both.

![Security tests](results/charts/6-security.png)

### Reproducing

| Experiment | Command (on the broker host, from the repo root) | Output |
|---|---|---|
| Latency (phone approvals) | the `curl` loop against `/request-action`, see `results/e1_latency.jsonl` | `results/e1_latency.jsonl` |
| High-usage warning | `stress-ng --cpu 0` on the target, then the same loop | `results/e2_busy.jsonl` |
| Baseline | `npx tsx scripts/baseline.ts` | `results/e3_baseline.jsonl` |
| Throughput | `bash scripts/loadtest.sh` | `results/e4_load_*.jsonl` |
| Security | `bash scripts/security-tests.sh` | `results/e5_security.jsonl` |
| Charts and images | `npx tsx scripts/charts.ts && npx tsx scripts/screenshots.ts` (on a machine with Edge or Chrome) | `results/report.html`, `results/charts/*.png` |

***

## Project Structure (Planned)

```
clawops/
├── README.md
├── skill/
│   ├── skill.md              # agent instructions
│   ├── monitor.ts            # Metrics fetching (provider-agnostic interface)
│   ├── actions.ts            # Remediation action handlers
│   ├── carbon.ts             # Carbon footprint estimation logic
│   └── thresholds.json       # Configurable alert thresholds
├── providers/
│   ├── aws.ts                # AWS adapter (EC2 + CloudWatch)
│   ├── gcp.ts                # GCP adapter (Compute Engine + Cloud Monitoring)
│   └── azure.ts              # Azure adapter (VMs + Azure Monitor)
├── terraform/
│   ├── main.tf               # Permissions & metric alarm setup
│   └── variables.tf
└── config/
    └── instances.json        # Instances to monitor (with provider field)
```

***

## Status

🚧 **This project is currently in active early development.** The architecture is defined and the prototype is being built. Contributions and feedback welcome.

***

> 🌍 *ClawOps is built with sustainability in mind — helping teams reduce not just operational costs, but their environmental footprint, one idle server at a time.*
