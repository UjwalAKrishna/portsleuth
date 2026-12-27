/** A listening socket and what the operating system says about its owner. */
export interface RawListener {
  port: number;
  address: string;
  pid: number | null;
  name: string | null;
  command: string | null;
  cwd: string | null;
  uptimeSeconds: number | null;
  memoryBytes: number | null;
}

/** A raw listener enriched with git and Docker context. */
export interface Listener extends RawListener {
  repo: string | null;
  branch: string | null;
  docker: string | null;
}

export type PortFilter = (port: number) => boolean;
