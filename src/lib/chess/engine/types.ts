/**
 * Core type definitions for Stockfish engine integration
 */

// UCI Protocol Types
export interface UCICommand {
  command: string;
  parameters?: Record<string, string | number | boolean>;
}

export interface UCIResponse {
  type: 'info' | 'bestmove' | 'option' | 'readyok' | 'uciok' | 'error';
  data: any;
  raw: string;
}

// Engine State Types
export enum EngineState {
  IDLE = 'idle',
  INITIALIZING = 'initializing',
  READY = 'ready',
  THINKING = 'thinking',
  ERROR = 'error',
  DISCONNECTED = 'disconnected'
}

export interface EngineInfo {
  name: string;
  author: string;
  version: string;
  options: EngineOption[];
}

export interface EngineOption {
  name: string;
  type: 'check' | 'spin' | 'combo' | 'button' | 'string';
  default?: any;
  min?: number;
  max?: number;
  var?: string[];
}

// Analysis Types
export interface PositionAnalysis {
  fen: string;
  depth: number;
  evaluation: number;
  bestMove: string;
  pv: string[];
  nodes: number;
  nps: number;
  time: number;
  mate?: number;
  multipv?: AnalysisLine[];
}

export interface AnalysisLine {
  pv: string[];
  evaluation: number;
  depth: number;
  mate?: number;
}

export interface AnalysisRequest {
  id: string;
  fen: string;
  depth?: number;
  time?: number;
  multipv?: number;
  priority?: 'low' | 'normal' | 'high';
  callback?: (analysis: PositionAnalysis) => void;
}

// Worker Message Types
export interface WorkerMessage {
  type: 'command' | 'response' | 'error' | 'ready' | 'info';
  id?: string;
  data: any;
}

// Event Types
export interface EngineEvents {
  'state-changed': EngineState;
  'analysis-complete': PositionAnalysis;
  'analysis-progress': Partial<PositionAnalysis>;
  'error': Error;
  'ready': void;
  'info': UCIResponse;
}

// Configuration Types
export interface StockfishConfig {
  wasmPath?: string;
  threads?: number;
  hash?: number;
  multiPV?: number;
  skillLevel?: number;
  depth?: number;
  time?: number;
}

export interface EnginePerformanceMetrics {
  averageResponseTime: number;
  totalRequests: number;
  failedRequests: number;
  queueLength: number;
  engineUptime: number;
}