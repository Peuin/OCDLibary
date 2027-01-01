DROP TRIGGER IF EXISTS book_translation_files_gc_after_delete ON book_translation_files;
DROP FUNCTION IF EXISTS enqueue_translation_file_gc();
DROP TABLE IF EXISTS translation_file_gc;
DROP TABLE IF EXISTS book_translation_files;
