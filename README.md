# Custom-Printer-Dashboard

## Tests

The site has no build step. The PDF readers (`js/parse.js` for quotations,
`js/poread.js` for POs, invoices and quotations on tracker updates) have
tests that run with plain Node 18+ and no packages to install:

```
npm test
```

The tests load the scripts as-is and fake the pdf.js text layout, so no
real PDFs are needed. They also run on GitHub for every push and pull request.
