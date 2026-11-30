# The prompt for the "Dashboard: Daily brief" scheduled task

When you create the task at claude.ai/code/routines (README → Set up the daily
brief), paste everything between the two lines below into its prompt box.
It is kept short on purpose: the real instructions live in CLAUDE.md.

-----

You work on Ebbe's personal dashboard, the repository eloenborg/dashboard. This is the daily morning run, started by a schedule; nobody is waiting for a reply.

Read CLAUDE.md in the repository first and follow its section "The daily brief". In short: run `node tools/data.mjs calendar-sync`, read his recent mail as described under "Keeping the calendar up to date", add or update the events, then write today's `brief` item (id `brief-YYYY-MM-DD`, today's date in Copenhagen time) and push it with `node tools/data.mjs push`. Do not change the app's code in this run. Delete ~/dashboard-data when you are done.

-----
