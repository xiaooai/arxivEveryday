declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    ARXIV_ISSUE_WRITER_EMAIL?: string;
    ARXIV_ISSUE_WRITE_TOKEN?: string;
  }
}
