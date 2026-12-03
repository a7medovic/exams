# exams
## Conventions
- Every page includes the shared footer: `<script src="footer.js"></script>` (root) or `<script src="../footer.js"></script>` (exam folders). Edit `footer.js` to change it everywhere.
- Every exam sends its results through `config.js`; the exam name decides which tab it gets in the results Google Sheet.
- Shared engine: `assets/quiz.js` and `assets/quiz.css`. A new exam is just a folder with an `index.html` (copy from any exam), an `exam.js` (title, `sheetTab`, optional `minutes`, and the questions) and, if it has pictures, an `img/` folder. Then add a card to the root `index.html`.
- Doctors start an exam with their name and phone number, and each phone gets one attempt per exam. The results script (`apps-script/Code.gs`, pasted into the results sheet's Apps Script) refuses a phone that already has a row in that exam's tab; to let someone retake, delete their row. The browser also keeps the attempt, so reloading resumes it (the timer keeps running) or shows the result.
