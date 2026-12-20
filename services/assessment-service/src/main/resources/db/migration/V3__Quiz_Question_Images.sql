-- A quiz keeps its own copy of each bank question, but the copy left the question's image out, so
-- no quiz ever showed one. New quizzes copy it from now on.
ALTER TABLE quiz_questions
    ADD COLUMN image_url VARCHAR(500) DEFAULT NULL;

-- Existing quizzes: a copy does not say which bank question it came from, so take the image only
-- where exactly one bank question has the same text and type. SHA2 compares the text byte for byte;
-- the column's collation would ignore case and accents.
UPDATE quiz_questions copy
    JOIN (SELECT SHA2(text, 256) AS text_hash, type, MAX(image_url) AS image_url
          FROM questions
          GROUP BY SHA2(text, 256), type
          HAVING COUNT(*) = 1) bank
    ON bank.text_hash = SHA2(copy.text, 256) AND bank.type = copy.type
SET copy.image_url = bank.image_url
WHERE bank.image_url IS NOT NULL;
