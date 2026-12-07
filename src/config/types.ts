/** The shape of tashfin.yaml after defaults (schemas/tashfin.schema.json is the source of the rules). */
export type Check = {
  name: string;
  stage: number;
  run: string;
  when?: string[];
  when_contains?: { file: string; pattern: string };
  fast: boolean;
  fast_run?: string;
  cwd?: string;
  timeout_s: number;
  needs?: string[];
  requires?: string;
  install?: string;
  fallback?: string;
  env?: Record<string, string>;
  cache?: { key: string[]; stamp: string };
  exclusive?: boolean;
  setup?: string;
  teardown?: string;
  retry?: string;
};

export type ForbidRule = { pattern: string; in?: string[]; reason: string; unless_near?: string; outside_tests?: boolean };

export type Config = {
  version: 1;
  /** Absolute path of the project's checkout (not in the file). */
  root: string;
  project: { name: string; default_branch: string; rules: string };
  preset: 'rust' | 'node' | 'python' | 'none';
  plan: { tasks: string; decisions: string };
  land: { mode: 'pr' | 'main' | 'none'; commit: string; trailer: string };
  flow: { mode: 'lean' | 'thorough'; fix_rounds: number; review_rounds: number; plan_max_lines: number; decide: 'owner' | 'auto' };
  review: { normal: string[]; high: string[]; high_when: string[] };
  lanes: {
    max: number;
    ports: { base: number; block: number; skip: number[] };
    disk: { min_free_gb: number; clean_below_gb: number; lane_max_gb: number };
    env: Record<string, string>;
  };
  services: { compose?: string };
  agent: { command: string; fast_model: string };
  sandbox?: {
    image: string;
    runtime: string;
    network: 'bridge' | 'host' | 'none';
    pass_env: string[];
    mounts: { source: string; target?: string; readonly?: boolean }[];
    docker_socket: boolean;
    extra_args: string[];
  };
  checks: Check[];
  e2e?: {
    run: string;
    retry?: string;
    setup?: string;
    teardown?: string;
    cwd?: string;
    specs?: string;
    spec_suffix: string;
    map?: string;
    when?: string[];
    needs?: string[];
    full_every: number;
    full_on_milestone_close: boolean;
    exclusive: boolean;
    timeout_s: number;
  };
  guard: {
    protected: string[];
    forbid_added: ForbidRule[];
    forbid_removed_lines_in: string[];
    secrets: string[];
    test_paths: string[];
    test_region?: string;
  };
};

/** What a stack preset supplies (presets/<name>/index.ts, default export). */
export type Preset = {
  name: string;
  /** Default checks; a project's `checks` replace them, `checks_extra` adds to them. */
  checks: (Pick<Check, 'name' | 'run'> & Partial<Check>)[];
  /** Guard patterns and test paths for this ecosystem, added to the project's. */
  guard?: Partial<Pick<Config['guard'], 'forbid_added' | 'forbid_removed_lines_in' | 'test_paths' | 'test_region'>>;
  /** Environment for a lane: build caches under the lane's own directory. */
  laneEnv?: (laneDir: string, cpuShare: number) => Record<string, string>;
  /**
   * Placeholders for fast checks, from the files a change touches: e.g. `{packages}` = the packages they belong to and
   * their dependents. null means no package changed, and a check using a placeholder is skipped.
   */
  placeholders?: (root: string, files: string[], env: Record<string, string>) => Record<string, string> | null;
  /** Frees superseded build output in a lane directory no build is using; returns GB freed. */
  prune?: (laneDir: string) => number;
};
