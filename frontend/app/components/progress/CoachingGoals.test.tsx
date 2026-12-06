import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GoalList, PatternCards, SuggestionFeed } from "./CoachingGoals";
import type {
  GoalOutcome,
  PatternCard,
  Suggestion,
  Weakness,
} from "@/app/lib/progressApi";

const noop = () => {};

function feed(suggestions: Suggestion[]) {
  return render(
    <SuggestionFeed
      suggestions={suggestions}
      onAdopt={noop}
      adoptedIds={new Set()}
    />,
  );
}

describe("SuggestionFeed", () => {
  it("links a themed suggestion into the puzzle trainer", () => {
    feed([
      {
        id: "phase:middlegame",
        title: "Tighten up your middlegame play",
        detail: "Averaging 80 centipawns lost.",
        category: "general",
        actionable: true,
        puzzleTheme: "middlegame",
      },
    ]);

    const link = screen.getByRole("link", { name: /drill middlegame/i });
    expect(link).toHaveAttribute("href", "/puzzles?theme=middlegame");
    expect(link).toHaveTextContent("Drill this");
  });

  it("offers no drill or goal button for an info suggestion", () => {
    feed([
      {
        id: "info:Sync and analyze your first games",
        title: "Sync and analyze your first games",
        detail: "Link a platform account, import games, and run analysis.",
        category: "general",
        actionable: false,
      },
    ]);

    expect(screen.queryByRole("link", { name: /drill/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /set as goal/i })).toBeNull();
    expect(screen.getByText("Sync and analyze your first games")).toBeVisible();
  });
});

const weakness: Weakness = {
  id: "square:f7",
  kind: "blunder-square",
  title: "Blunders cluster on f7",
  detail: "4 blunders landed on f7 across 9 analyzed games.",
  severity: "high",
  evidence: { games: 9, blunders: 4, sampleGameIds: ["game_7"] },
  coaching: {
    why: "A repeated destination square is a repeated blind spot.",
    practice: "Name the enemy piece that can reach f7 before moving there.",
    drillTheme: "hangingPiece",
  },
};

const card: PatternCard = {
  id: weakness.id,
  title: weakness.title,
  detail: weakness.detail,
  severity: weakness.severity,
  weakness,
};

describe("PatternCards", () => {
  it("renders the backend weakness with its coaching and actions", () => {
    render(
      <PatternCards
        patterns={[card]}
        onAdopt={noop}
        adoptedIds={new Set()}
      />,
    );

    expect(screen.getByRole("heading", { name: /weaknesses/i })).toBeVisible();
    expect(screen.getByText("Blunders cluster on f7")).toBeVisible();
    expect(screen.getByText(/4 blunders landed on f7/i)).toBeVisible();
    expect(screen.getByText(/repeated blind spot/i)).toBeVisible();
    expect(screen.getByText(/Name the enemy piece/i)).toBeVisible();
    expect(screen.getByRole("link", { name: /review a game/i })).toHaveAttribute(
      "href",
      "/analyze?gameId=game_7",
    );
    expect(screen.getByRole("link", { name: /drill hanging piece/i })).toHaveAttribute(
      "href",
      "/puzzles?theme=hangingPiece",
    );
    expect(screen.getByRole("button", { name: /set as goal/i })).toBeEnabled();
  });

  it("does not offer a goal once adopted", () => {
    render(
      <PatternCards
        patterns={[card]}
        onAdopt={noop}
        adoptedIds={new Set([weakness.id])}
      />,
    );
    expect(screen.getByRole("button", { name: /goal set/i })).toBeDisabled();
  });

  it("keeps sample cards labelled and free of actions", () => {
    render(
      <PatternCards
        patterns={[
          {
            id: "sample-time-trouble",
            title: "Time trouble decides more games than tactics do",
            detail: "Synthetic sample.",
            severity: "medium",
          },
        ]}
        sample
      />,
    );

    expect(screen.getByText("Sample")).toBeVisible();
    expect(screen.queryByRole("button", { name: /set as goal/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /review a game/i })).toBeNull();
  });
});

describe("PatternCards (tilt)", () => {
  it("renders the backend's association with its evidence games", () => {
    const tilt: Weakness = {
      id: "tilt:after-losses",
      kind: "tilt",
      title: "Results after two losses are associated with a lower win rate",
      detail: "You won 0 of 12 games after two losses (0%), against 43% baseline.",
      severity: "high",
      evidence: { games: 12, winRate: 0, sampleGameIds: ["game_9"] },
      coaching: {
        why: "This is an association measured in your own archive, not proof of cause.",
        practice: "Stop after two losses: take a short break.",
      },
    };

    render(
      <PatternCards
        patterns={[
          {
            id: tilt.id,
            title: tilt.title,
            detail: tilt.detail,
            severity: tilt.severity,
            weakness: tilt,
          },
        ]}
        onAdopt={noop}
        adoptedIds={new Set()}
      />,
    );

    expect(screen.getByText(/associated with a lower win rate/)).toBeVisible();
    expect(screen.getByRole("link", { name: /review a game/i })).toHaveAttribute(
      "href",
      "/analyze?gameId=game_9",
    );
    expect(screen.getByText(/Stop after two losses/)).toBeVisible();
    expect(screen.queryByText(/caused by/)).toBeNull();
  });
});

describe("GoalList", () => {
  it("offers both completing and removing a goal", () => {
    render(
      <GoalList
        goals={[{ id: "goal_1", title: "Review the Sicilian", detail: "0W–3L." }]}
        onRemove={noop}
        onComplete={noop}
      />,
    );

    expect(
      screen.getByRole("button", { name: /mark goal complete: Review the Sicilian/i }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: /remove goal: Review the Sicilian/i }),
    ).toBeEnabled();
  });

  it("reads a goal outcome as an improvement when the delta moved the right way", () => {
    const outcome: GoalOutcome = {
      goalId: "goal_1",
      target: "accuracy:average",
      metric: "accuracy",
      label: "Average accuracy",
      unit: "percent",
      basis: null,
      before: { games: 8, value: 70 },
      after: { games: 5, value: 85 },
      delta: 15,
      improved: true,
    };

    render(
      <GoalList
        goals={[{ id: "goal_1", title: "Sharpen your accuracy" }]}
        outcomes={{ goal_1: outcome }}
        onRemove={noop}
        onComplete={noop}
      />,
    );

    expect(
      screen.getByText("Average accuracy: 70% to 85% since you set this."),
    ).toBeVisible();
  });

  it("says there is no evidence yet instead of showing a zero", () => {
    const outcome: GoalOutcome = {
      goalId: "goal_1",
      target: "square:f7",
      metric: "blunder-square",
      label: "Blunders on f7 per game",
      unit: "per-game",
      basis: null,
      before: { games: 4, value: 0.5 },
      after: { games: 0, value: null },
      delta: null,
      improved: null,
    };

    render(
      <GoalList
        goals={[{ id: "goal_1", title: "Stop dropping f7" }]}
        outcomes={{ goal_1: outcome }}
        onRemove={noop}
        onComplete={noop}
      />,
    );

    expect(
      screen.getByText(/no analysed games since you set this yet/i),
    ).toBeVisible();
  });
});
