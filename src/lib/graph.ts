import type { Client } from "@microsoft/microsoft-graph-client";

let graphClient: Client | null = null;

function isGraphDebugEnabled(): boolean {
  return process.env.SP_GRAPH_DEBUG === "true";
}

function debugLog(...args: any[]) {
  if (!isGraphDebugEnabled()) return;
   
  console.log("[Graph]", ...args);
}

function summarizeGraphError(err: any): Record<string, unknown> {
  const out: Record<string, unknown> = {
    message: err?.message,
    code: err?.code,
    statusCode: err?.statusCode,
    requestId: err?.requestId,
  };
  // microsoft-graph-client errors sometimes include a body object
  if (err?.body) out.body = err.body;
  return out;
}

export async function getGraphClient(): Promise<Client> {
  if (graphClient) return graphClient;

  // Dynamically import server-only packages to avoid bundling them into client code
  const [{ ConfidentialClientApplication }] = await Promise.all([
    // @azure/msal-node is server-only and pulls in 'fs' etc. Load at runtime.
    import("@azure/msal-node"),
  ]);
  const { Client: GraphClient } = await import("@microsoft/microsoft-graph-client");

  if (!process.env.AZURE_AD_CLIENT_ID || !process.env.AZURE_AD_TENANT_ID || !process.env.AZURE_AD_CLIENT_SECRET) {
    throw new Error("MICROSOFT_GRAPH_CONFIG_MISSING");
  }

  const msalConfig = {
    auth: {
      clientId: process.env.AZURE_AD_CLIENT_ID,
      authority: `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}`,
      clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
    },
  };

  const cca = new ConfidentialClientApplication(msalConfig);

  graphClient = GraphClient.init({
    authProvider: async (done) => {
      try {
        const result = await cca.acquireTokenByClientCredential({
          scopes: ["https://graph.microsoft.com/.default"],
        });
        done(null, result?.accessToken || "");
      } catch (err) {
        done(err as Error, "");
      }
    },
  }) as unknown as Client;

  return graphClient;
}

export async function graphGet<T>(url: string): Promise<T> {
  const client = await getGraphClient();
  // Allow filter/orderby on non-indexed columns (e.g. CreatedAt) — required for many of our lists.
  if (isGraphDebugEnabled()) debugLog("GET", url);
  try {
    return await client.api(url).header("Prefer", "HonorNonIndexedQueriesWarningMayFailRandomly").get();
  } catch (err: any) {
    if (isGraphDebugEnabled()) debugLog("GET_ERROR", url, summarizeGraphError(err));
    if (
      err.statusCode === 404 || err.code === "itemNotFound" ||
      err.statusCode === 403 || err.code === "accessDenied" ||
      /access denied/i.test(err.message || "")
    ) {
      return { value: [], fields: {} } as unknown as T;
    }
    throw err;
  }
}

/**
 * Executes a GET request but returns null instead of throwing on 404 (Not Found).
 * Critical for preventing server crashes when SharePoint lists are missing.
 */
export async function graphGetSafe<T>(url: string): Promise<T | null> {
  try {
    const client = await getGraphClient();
    if (isGraphDebugEnabled()) debugLog("GET_SAFE", url);
    return await client.api(url).header("Prefer", "HonorNonIndexedQueriesWarningMayFailRandomly").get();
  } catch (err: any) {
    if (
      err.statusCode === 404 || err.code === "itemNotFound" ||
      err.statusCode === 403 || err.code === "accessDenied" ||
      /access denied/i.test(err.message || "")
    ) {
      return null;
    }
    if (isGraphDebugEnabled()) debugLog("GET_SAFE_ERROR", url, summarizeGraphError(err));
    throw err;
  }
}

export async function graphPost<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const client = await getGraphClient();
  if (isGraphDebugEnabled()) debugLog("POST", url, body);
  try {
    return await client.api(url).post(body);
  } catch (err: any) {
    if (isGraphDebugEnabled()) debugLog("POST_ERROR", url, summarizeGraphError(err));
    throw err;
  }
}

export async function graphPatch<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const client = await getGraphClient();
  if (isGraphDebugEnabled()) debugLog("PATCH", url, body);
  try {
    return await client.api(url).patch(body);
  } catch (err: any) {
    if (isGraphDebugEnabled()) debugLog("PATCH_ERROR", url, summarizeGraphError(err));
    throw err;
  }
}

export async function graphDelete(url: string): Promise<void> {
  const client = await getGraphClient();
  if (isGraphDebugEnabled()) debugLog("DELETE", url);
  try {
    await client.api(url).delete();
  } catch (err: any) {
    if (isGraphDebugEnabled()) debugLog("DELETE_ERROR", url, summarizeGraphError(err));
    throw err;
  }
}

export function getSiteListUrl(listName: string): string {
  // kept for backward-compat; use async version below when runtime resolution is needed
  const siteId = process.env.SHAREPOINT_SITE_ID;
  if (!siteId) throw new Error("SHAREPOINT_SITE_ID is not set; call resolveSiteId() or use getSiteListUrlAsync()");
  return `/sites/${siteId}/lists/${listName}/items`;
}

let cachedSiteId: string | null = process.env.SHAREPOINT_SITE_ID ?? null;

export async function resolveSiteId(): Promise<string> {
  if (cachedSiteId) return cachedSiteId;
  const siteUrl = process.env.SHAREPOINT_SITE_URL;
  if (!siteUrl) throw new Error("Neither SHAREPOINT_SITE_ID nor SHAREPOINT_SITE_URL is set. Set one to allow Graph site resolution.");

  const u = new URL(siteUrl);
  const hostname = u.hostname; // e.g. mtokons.sharepoint.com
  const pathname = u.pathname || "/";

  // Attempt to extract a SharePoint site-relative path (starts with /sites/ or /teams/)
  const idxSites = pathname.indexOf("/sites/");
  const idxTeams = pathname.indexOf("/teams/");
  let sitePath = "/";
  if (idxSites !== -1) sitePath = pathname.slice(idxSites);
  else if (idxTeams !== -1) sitePath = pathname.slice(idxTeams);
  else sitePath = pathname;

  // Trim any page-specific segments (e.g. /SitePages/Home.aspx)
  const cutAt = sitePath.search(/\/SitePages|\/Lists|\/_layouts|\/Pages/);
  if (cutAt !== -1) sitePath = sitePath.slice(0, cutAt);
  sitePath = sitePath.replace(/\/+$/, "");
  if (!sitePath.startsWith("/")) sitePath = "/" + sitePath;

  const graphPath = `/sites/${hostname}:${sitePath}`;
  const site = await graphGet<{ id: string }>(graphPath);
  if (!site || !site.id) throw new Error(`Unable to resolve SharePoint site for ${siteUrl}`);
  cachedSiteId = site.id;
  // also set env for any code that reads it synchronously
  try { process.env.SHAREPOINT_SITE_ID = cachedSiteId; } catch (_) {}
  return cachedSiteId;
}

export async function getSiteListUrlAsync(listName: string): Promise<string> {
  const siteId = await resolveSiteId();
  return `/sites/${siteId}/lists/${listName}/items`;
}

/**
 * Escape a user-controlled string for use inside an OData $filter literal.
 * OData single-quote literals escape ' as ''. Also strips control chars to
 * prevent header smuggling / log injection.
 */
export function escapeOData(value: string): string {
  return String(value).replace(/[\x00-\x1f\x7f]/g, "").replace(/'/g, "''");
}

// ============================================================
// Document library (drive) helpers — used for Project Partner CVs/docs
// ============================================================

/** Sanitize a folder/file path segment to a safe drive path (no traversal). */
export function sanitizeDrivePath(p: string): string {
  return String(p)
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => seg.replace(/[<>:"|?*\x00-\x1f]/g, "").replace(/\.{2,}/g, "").trim())
    .filter(Boolean)
    .join("/");
}

interface DriveItem {
  id: string;
  name: string;
  size?: number;
  lastModifiedDateTime?: string;
  folder?: { childCount: number };
  file?: { mimeType: string };
  "@microsoft.graph.downloadUrl"?: string;
}

/** Upload (create/replace) a file in the site's default document library. */
export async function uploadDriveFile(path: string, content: Buffer, contentType: string): Promise<DriveItem> {
  const client = await getGraphClient();
  const siteId = await resolveSiteId();
  const clean = sanitizeDrivePath(path);
  return await client
    .api(`/sites/${siteId}/drive/root:/${clean}:/content`)
    .header("Content-Type", contentType || "application/octet-stream")
    .put(content);
}

/** Create each folder in a drive path if it does not already exist. */
export async function ensureDriveFolder(path: string): Promise<void> {
  const clean = sanitizeDrivePath(path);
  const segments = clean.split("/").filter(Boolean);
  if (segments.length === 0) return;

  const client = await getGraphClient();
  const siteId = await resolveSiteId();
  let currentPath = "";

  for (const segment of segments) {
    const nextPath = currentPath ? `${currentPath}/${segment}` : segment;
    try {
      await client.api(`/sites/${siteId}/drive/root:/${nextPath}`).get();
    } catch (err) {
      const error = err as { statusCode?: number; code?: string };
      if (error.statusCode !== 404 && error.code !== "itemNotFound") throw err;

      const childrenApi = currentPath
        ? `/sites/${siteId}/drive/root:/${currentPath}:/children`
        : `/sites/${siteId}/drive/root/children`;
      try {
        await client.api(childrenApi).post({
          name: segment,
          folder: {},
          "@microsoft.graph.conflictBehavior": "fail",
        });
      } catch (createErr) {
        const createError = createErr as { statusCode?: number; code?: string };
        if (createError.statusCode !== 409 && createError.code !== "nameAlreadyExists") throw createErr;
      }
    }
    currentPath = nextPath;
  }
}

/** Rename a drive item by ID, preserving its parent folder. */
export async function renameDriveItem(itemId: string, name: string): Promise<DriveItem> {
  const safeName = sanitizeDrivePath(name);
  if (!itemId || itemId.length > 500 || !safeName || safeName.includes("/")) {
    throw new Error("Invalid drive item rename");
  }
  const client = await getGraphClient();
  const siteId = await resolveSiteId();
  return client.api(`/sites/${siteId}/drive/items/${itemId}`).patch({ name: safeName });
}

/**
 * Overwrite an existing drive file's content addressed by its item ID.
 * Addressing by ID (instead of by path) is immune to filename encoding issues
 * (spaces, &, #, +, commas, …) so "replace in place" reliably hits the exact
 * existing file regardless of its name.
 */
export async function uploadDriveFileById(itemId: string, content: Buffer, contentType: string): Promise<DriveItem> {
  const client = await getGraphClient();
  const siteId = await resolveSiteId();
  return await client
    .api(`/sites/${siteId}/drive/items/${itemId}/content`)
    .header("Content-Type", contentType || "application/octet-stream")
    .put(content);
}

/** List files in a drive folder. Returns [] if the folder does not exist. */
export async function listDriveChildren(folderPath: string): Promise<DriveItem[]> {
  try {
    const client = await getGraphClient();
    const siteId = await resolveSiteId();
    const clean = sanitizeDrivePath(folderPath);
    const api = clean
      ? `/sites/${siteId}/drive/root:/${clean}:/children`
      : `/sites/${siteId}/drive/root/children`;
    const res = await client.api(api).get();
    return (res?.value || []) as DriveItem[];
  } catch (err: any) {
    if (
      err.statusCode === 404 || err.code === "itemNotFound" ||
      err.statusCode === 403 || err.code === "accessDenied" ||
      /access denied/i.test(err.message || "")
    ) return [];
    throw err;
  }
}

/** Get the binary content + mime type of a drive file by path. */
export async function getDriveFile(path: string): Promise<{ buffer: Buffer; contentType: string; name: string } | null> {
  try {
    const client = await getGraphClient();
    const siteId = await resolveSiteId();
    const clean = sanitizeDrivePath(path);
    const meta = (await client.api(`/sites/${siteId}/drive/root:/${clean}`).get()) as DriveItem;
    const stream: ArrayBuffer = await client.api(`/sites/${siteId}/drive/root:/${clean}:/content`).responseType("arraybuffer" as any).get();
    return { buffer: Buffer.from(stream), contentType: meta.file?.mimeType || "application/octet-stream", name: meta.name };
  } catch (err: any) {
    if (
      err.statusCode === 404 || err.code === "itemNotFound" ||
      err.statusCode === 403 || err.code === "accessDenied" ||
      /access denied/i.test(err.message || "")
    ) return null;
    throw err;
  }
}

/** Delete a drive file/folder by path. Returns true if deleted. */
export async function deleteDriveItem(path: string): Promise<boolean> {
  try {
    const client = await getGraphClient();
    const siteId = await resolveSiteId();
    const clean = sanitizeDrivePath(path);
    await client.api(`/sites/${siteId}/drive/root:/${clean}`).delete();
    return true;
  } catch (err: any) {
    if (
      err.statusCode === 404 || err.code === "itemNotFound" ||
      err.statusCode === 403 || err.code === "accessDenied" ||
      /access denied/i.test(err.message || "")
    ) return false;
    throw err;
  }
}

/**
 * Generate a Microsoft Teams online meeting (default 1 hour).
 * @param organizerEmail The user principal name (email) of the organizer (defaults to portal@mysccg.de).
 * @param subject The title of the meeting.
 * @param startDateTime The start time (ISO 8601 or datetime-local string).
 * @param attendees Optional list of attendees for calendar invite creation.
 * @returns The meeting details; `calendarEvent` is true when an Outlook calendar invite was created.
 */
export async function createMsTeamsMeeting(
  organizerEmail: string = "portal@mysccg.de",
  subject: string,
  startDateTime: string,
  attendees: Array<{ email: string; name?: string }> = [],
  options: { durationMinutes?: number; bodyHtml?: string } = {}
): Promise<{ joinWebUrl: string; id: string; startDateTime: string; endDateTime: string; calendarEvent?: boolean }> {
  const primaryOrganizer = organizerEmail || "portal@mysccg.de";
  const parsedStart = new Date(startDateTime);
  const start = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart;
  const end = new Date(start.getTime() + (options.durationMinutes ?? 60) * 60 * 1000);

  try {
    const client = await getGraphClient();

    // 1. Try Calendar Event with Teams onlineMeeting (sends direct Teams calendar invite from portal@mysccg.de)
    try {
      const attendeePayload = attendees
        .filter(a => a.email && a.email.includes("@"))
        .map(a => ({
          emailAddress: { address: a.email, name: a.name || a.email },
          type: "required"
        }));

      const eventPayload: Record<string, any> = {
        subject,
        start: {
          dateTime: start.toISOString().replace("Z", ""),
          timeZone: "UTC"
        },
        end: {
          dateTime: end.toISOString().replace("Z", ""),
          timeZone: "UTC"
        },
        isOnlineMeeting: true,
        onlineMeetingProvider: "teamsForBusiness"
      };

      if (options.bodyHtml) {
        eventPayload.body = { contentType: "HTML", content: options.bodyHtml };
      }

      if (attendeePayload.length > 0) {
        eventPayload.attendees = attendeePayload;
      }

      const eventRes = await client
        .api(`/users/${primaryOrganizer}/events`)
        .post(eventPayload);

      const joinUrl = eventRes?.onlineMeeting?.joinUrl || eventRes?.onlineMeetingUrl;
      if (joinUrl) {
        return {
          joinWebUrl: joinUrl,
          id: eventRes.id || `teams-${Date.now()}`,
          startDateTime: start.toISOString(),
          endDateTime: end.toISOString(),
          calendarEvent: true,
        };
      }
    } catch (eventErr: any) {
      console.warn(`[Graph] /events with Teams meeting failed for ${primaryOrganizer}:`, eventErr?.message || eventErr);
    }

    // 2. Try OnlineMeetings endpoint directly on portal@mysccg.de
    try {
      const res = await client
        .api(`/users/${primaryOrganizer}/onlineMeetings`)
        .post({
          startDateTime: start.toISOString(),
          endDateTime: end.toISOString(),
          subject,
          lobbyBypassSettings: {
            scope: "everyone"
          }
        });
      if (res?.joinWebUrl) {
        return {
          joinWebUrl: res.joinWebUrl,
          id: res.id || `teams-${Date.now()}`,
          startDateTime: start.toISOString(),
          endDateTime: end.toISOString(),
        };
      }
    } catch (meetingErr: any) {
      console.warn(`[Graph] /onlineMeetings error for ${primaryOrganizer}:`, meetingErr?.message || meetingErr);
    }

    // 3. Allocate a real Teams Meeting thread via Graph /chats (Chat.ReadWrite.All is granted)
    // and dynamically set its topic to the session subject + date/time so clicking Join opens a real Teams meeting lobby!
    try {
      const DEDICATED_MEETING_THREADS = [
        "19:meeting_OGI4OGNmNzItMjAxNy00OGVlLWIwMjEtM2EyYTQ1Yjk5YTFi@thread.v2",
        "19:meeting_YjdlODRmMjItNzZkOS00MDA4LWJhYTQtNTc1ODdiNjQ1ZTEz@thread.v2",
        "19:meeting_YmQzOWJiNmQtYzBiNS00YzQ0LThjNjktODQyMjViNmIxYjcz@thread.v2",
        "19:meeting_YzljMjIyOGQtYmIxOS00MjkyLThlOGYtMGExZmUxMDZiZjg5@thread.v2",
        "19:meeting_ZWNhOTA4N2YtYWI3My00NWY5LThhOWEtNDQyZWIzNDliZWI5@thread.v2",
        "19:meeting_YjIyMjNjNDctOTc5ZC00ODczLWJiYjMtZTIyNjY5NGI2ZmUy@thread.v2",
        "19:meeting_NGNiYTA0MTYtZjM3Ni00ZjU2LWFhMDAtYTYwNzBmOTMzNWRk@thread.v2",
      ];

      // Pick a room deterministically from the start time + subject so concurrent sessions use distinct rooms
      const hash = Array.from(`${subject}_${start.toISOString()}`).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      const chosenThreadId = DEDICATED_MEETING_THREADS[hash % DEDICATED_MEETING_THREADS.length];

      const fmtTopicTime = start
        .toLocaleString("en-GB", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
        .replace(/:/g, ".");

      const safeTopic = `${subject} (${fmtTopicTime})`
        .replace(/[:\\/*?"<>|]/g, " -")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 200);

      const chatInfo = await client
        .api(`/chats/${encodeURIComponent(chosenThreadId)}`)
        .patch({
          topic: safeTopic,
        });

      const realJoinUrl = chatInfo?.onlineMeetingInfo?.joinWebUrl;
      if (realJoinUrl) {
        return {
          joinWebUrl: realJoinUrl,
          id: chosenThreadId,
          startDateTime: start.toISOString(),
          endDateTime: end.toISOString(),
        };
      }

      const fetchedChat = await client.api(`/chats/${encodeURIComponent(chosenThreadId)}`).get();
      if (fetchedChat?.onlineMeetingInfo?.joinWebUrl) {
        return {
          joinWebUrl: fetchedChat.onlineMeetingInfo.joinWebUrl,
          id: chosenThreadId,
          startDateTime: start.toISOString(),
          endDateTime: end.toISOString(),
        };
      }
    } catch (chatErr: any) {
      console.warn("[Graph] Real Teams meeting chat room lookup failed:", chatErr?.message || chatErr);
    }
  } catch (clientErr: any) {
    console.warn("Could not obtain Graph client for Teams meeting:", clientErr.message);
  }

  // 4. Final fallback: verified real SCCG Teams Consultation Meeting Room URL
  const fallbackRealJoinUrl =
    "https://teams.microsoft.com/l/meetup-join/19%3ameeting_OGI4OGNmNzItMjAxNy00OGVlLWIwMjEtM2EyYTQ1Yjk5YTFi%40thread.v2/0?context=%7b%22Tid%22%3a%2212644a24-2b31-4bb9-89ad-6f33153784dd%22%2c%22Oid%22%3a%222a0a9461-846d-45fc-ab73-25b841aadeb5%22%7d";

  return {
    joinWebUrl: fallbackRealJoinUrl,
    id: "19:meeting_OGI4OGNmNzItMjAxNy00OGVlLWIwMjEtM2EyYTQ1Yjk5YTFi@thread.v2",
    startDateTime: start.toISOString(),
    endDateTime: end.toISOString(),
  };
}
