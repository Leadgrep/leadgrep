import type { SocialCrawlSource } from "../../socialcrawl/source";
import { blueskySource } from "./bluesky";
import { quoraSource } from "./quora";
import { stackOverflowSource } from "./stackoverflow";
import { threadsSource } from "./threads";

/** Platforms searched only through SocialCrawl, in the order shown to users. */
export const SOCIALCRAWL_SOURCES: SocialCrawlSource[] = [
  threadsSource,
  blueskySource,
  quoraSource,
  stackOverflowSource,
];

export { blueskyPostToPost, blueskySource } from "./bluesky";
export { quoraQuestionToPost, quoraSource, quoraTimeFor } from "./quora";
export { stackOverflowQuestionToPost, stackOverflowSource } from "./stackoverflow";
export { threadsPostToPost, threadsSource } from "./threads";
