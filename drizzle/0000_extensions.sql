-- Extensões usadas pelo modelo de dados (spec 5.1):
-- citext (e-mails sem diferença de maiúsculas), pg_trgm (busca e similaridade), unaccent (busca sem acento).
CREATE EXTENSION IF NOT EXISTS citext;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;
