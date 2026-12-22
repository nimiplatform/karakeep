export interface KarakeepUserProfile {
  readonly id: string;
  readonly name?: string | null;
  readonly email?: string | null;
  readonly image?: string | null;
  readonly localUser: boolean;
}

export interface KarakeepBookmarkTag {
  readonly id: string;
  readonly name: string;
  readonly attachedBy: 'ai' | 'human';
}

export interface KarakeepBookmarkAsset {
  readonly id: string;
  readonly assetType: string;
  readonly fileName?: string | null;
}

export interface KarakeepLinkContent {
  readonly type: 'link';
  readonly url: string;
  readonly title?: string | null;
  readonly description?: string | null;
  readonly imageUrl?: string | null;
  readonly imageAssetId?: string | null;
  readonly screenshotAssetId?: string | null;
  readonly pdfAssetId?: string | null;
  readonly fullPageArchiveAssetId?: string | null;
  readonly favicon?: string | null;
  readonly htmlContent?: string | null;
  readonly contentAssetId?: string | null;
  readonly crawledAt?: string | null;
  readonly crawlStatus?: 'success' | 'failure' | 'pending' | null;
  readonly author?: string | null;
  readonly publisher?: string | null;
  readonly datePublished?: string | null;
  readonly dateModified?: string | null;
}

export interface KarakeepTextContent {
  readonly type: 'text';
  readonly text: string;
  readonly sourceUrl?: string | null;
}

export interface KarakeepAssetContent {
  readonly type: 'asset';
  readonly assetType: 'image' | 'pdf';
  readonly assetId: string;
  readonly fileName?: string | null;
  readonly sourceUrl?: string | null;
  readonly size?: number | null;
  readonly content?: string | null;
}

export interface KarakeepUnknownContent {
  readonly type: 'unknown';
}

export type KarakeepBookmarkContent =
  | KarakeepLinkContent
  | KarakeepTextContent
  | KarakeepAssetContent
  | KarakeepUnknownContent;

export interface KarakeepBookmark {
  readonly id: string;
  readonly createdAt: string;
  readonly modifiedAt?: string | null;
  readonly title?: string | null;
  readonly archived: boolean;
  readonly favourited: boolean;
  readonly taggingStatus?: 'success' | 'failure' | 'pending' | null;
  readonly summarizationStatus?: 'success' | 'failure' | 'pending' | null;
  readonly note?: string | null;
  readonly summary?: string | null;
  readonly source?: string | null;
  readonly userId: string;
  readonly tags: readonly KarakeepBookmarkTag[];
  readonly content: KarakeepBookmarkContent;
  readonly assets?: readonly KarakeepBookmarkAsset[];
}

export interface KarakeepPaginatedBookmarks {
  readonly bookmarks: readonly KarakeepBookmark[];
  readonly nextCursor: string | null;
}

export interface KarakeepList {
  readonly id: string;
  readonly name: string;
  readonly description?: string | null;
  readonly icon: string;
  readonly parentId?: string | null;
  readonly type?: 'manual' | 'smart';
  readonly query?: string | null;
  readonly public: boolean;
  readonly hasCollaborators: boolean;
  readonly userRole: 'owner' | 'editor' | 'viewer' | 'public';
}

export interface KarakeepTag {
  readonly id: string;
  readonly name: string;
  readonly numBookmarks: number;
  readonly numBookmarksByAttachedType?: {
    readonly ai?: number;
    readonly human?: number;
  };
}

export type KarakeepReconnectReason =
  | 'legacy-plaintext-purged'
  | 'encryption-unavailable'
  | 'session-only-reconnect';

export interface KarakeepReconnectHint {
  readonly serverUrl: string;
  readonly serverLabel: string;
  readonly userName: string;
  readonly reason: KarakeepReconnectReason;
}

export interface ConnectedKarakeepSession {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly userId: string;
  readonly userName: string;
  readonly userEmail: string | null;
  readonly localUser: boolean;
  readonly connectedAt: string;
  readonly proxyBaseUrl: string;
  readonly connectionId?: string;
  readonly sessionOnly?: boolean;
}

export interface VerifiedKarakeepTestResult {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly userId: string;
  readonly userName: string;
  readonly userEmail: string | null;
  readonly localUser: boolean;
}

export interface KarakeepHostBridge {
  readonly getConnection: () => Promise<ConnectedKarakeepSession | null>;
  readonly getReconnectHint?: () => Promise<KarakeepReconnectHint | null>;
  readonly testConnection: (payload: {
    readonly serverUrl: string;
    readonly apiKey: string;
  }) => Promise<VerifiedKarakeepTestResult>;
  readonly connect: (payload: {
    readonly serverUrl: string;
    readonly apiKey: string;
  }) => Promise<ConnectedKarakeepSession>;
  readonly disconnect: () => Promise<{ readonly ok: boolean }>;
  readonly openExternal: (url: string) => Promise<{ readonly ok: boolean }>;
}

declare global {
  interface Window {
    karakeepNimiHost?: KarakeepHostBridge;
  }
}
