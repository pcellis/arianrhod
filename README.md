# Arianrhod Time Tracking

This is a custom time tracking plugin that is entirely designed to suit my needs
for time tracking within Obsidian. It is, thus, _extremely_ opinionated.

* The daily note plugin must be enabled.
* Time tracking relies on the plugin pointing at specific sections of daily note files.
* Allocation of time to specific tasks is done using the built-in Obsidian tagging system.

## Entering Leave

The plugin assumes that users track sick leave, vacation leave, and out of office
time as distinct types. While summaries will account for vacation and sick leave
entries in their totals, out of office time is considered ignored.

The plugin also assumes that the user will differentiate between leave taken and
leave reported or filed. This provides a nice mechanism to see what leave may still
need to be reported in an organization's leave system.

## Markdown Code Blocks

The plugin works mostly via Markdown code blocks. The following blocks are
available:

### timetrack

`````md
```timetrack
```
`````

This block enables reporting daily file information based on the plugin's configured
time tracking header. It only reports information in the file that the block is
embedded in. Hint: add yourself a daily note template and add appropriate sections,
then add this block as part of the template.

### timetracksummary

`````md
```timetracksummary
```
`````

This shows a report of all year-to-date time entries found in the vault. The
report breaks out reporting to the current date and future dates into separate
sections. Grand totals only calculate based on entries up to and including the
current date.

### timetrackweek

`````md
```timetrackweek
```
`````

This shows a report of all tags utilized within the current week of the year,
including a pie chart showing time allocations across the total amount of time
entered for the week.

### timetrackalltags

`````md
```timetrackalltags
```
`````

This shows a report of all tags utilized within the current year, including a
pie chart showing time allocations across the total amount of time entered for
the year. Dates past the current date are excluded.

## Manually installing the plugin

- Copy over `main.js`, `styles.css`, `manifest.json` to your vault `VaultFolder/.obsidian/plugins/arianrhod/`.
