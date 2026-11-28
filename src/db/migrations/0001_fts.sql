-- Plain FTS5 table (no external content). Only PostRepository writes it, in the same transaction as posts.
CREATE VIRTUAL TABLE `posts_fts` USING fts5(post_id UNINDEXED, text, alt_text, author, tokenize = 'unicode61 remove_diacritics 2');
