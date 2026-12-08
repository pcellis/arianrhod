import {
    TFile,
    MarkdownPostProcessorContext,
    MarkdownRenderChild
} from "obsidian";

import {
    TimeEntry,
    FileProcessingResult,
    FileProcessor
} from './FileProcessor';

import {
    hours
} from './common';

import * as Const from './constants';

import TimeTrackingPlugin from "./main";

export class DailyTimeTrackRenderer extends MarkdownRenderChild {
    plugin: TimeTrackingPlugin;
    source: string;
    ctx: MarkdownPostProcessorContext;

    constructor(
        plugin: TimeTrackingPlugin,
        containerEl: HTMLElement,
        source: string,
        ctx: MarkdownPostProcessorContext
    ) {
        super(containerEl);
        this.plugin = plugin;
        this.source = source;
        this.ctx = ctx;
    }

    async onload() {
        // Initial render.
        await this.render();

        // Listen for metadata/frontmatter/file updates after Obsidian finishes indexing
        this.registerEvent(
            this.plugin.app.metadataCache.on('changed', async (file: TFile) => {
                // Optional: Only reload if the change occurred in the file containing this block
                if (file.path === this.ctx.sourcePath) {
                    await this.render();
                }
            })
        );
    }

    async render() {
        // Clear previous DOM content before re-rendering
        this.containerEl.empty();

        const fileProcessor: FileProcessor = new FileProcessor(this.plugin.settings, this.plugin.app);
        const file = this.plugin.app.vault.getFileByPath(this.ctx.sourcePath);
        const result: FileProcessingResult = await fileProcessor.processNoteFile(file);

        if (result.timeEntries.length == 0) {
            const div = this.containerEl.createEl('div');
            div.innerText = 'No time entries found.';

            return;
        }

        const para = this.containerEl.createEl('p');
        para.innerHTML +=
            `<strong>Hours Worked Today:</strong> <code>${hours(result.duration.noLeave)}</code> ` +
            `<strong>Leave Hours:</strong> <code>${hours(result.duration.leave)}</code> ` +
            `<strong>Total:</strong> <code>${hours(result.duration.total)}</code>`;

        const table = this.containerEl.createEl('table', { cls: 'obstt-listing-table' });
        const headerRow = table.createEl('tr');

        headerRow.createEl('th').innerHTML = 'Start<br/>Time';
        headerRow.createEl('th').innerHTML = 'End<br/>Time';
        headerRow.createEl('th', { text: 'Leave?' });
        headerRow.createEl('th').innerHTML = 'Hours<br/>In Entry';
        headerRow.createEl('th').innerHTML = 'Total<br/>(No Leave)';
        headerRow.createEl('th', { text: 'Total' });
        headerRow.createEl('th', { text: 'Tags', cls: 'obstt-tags-cell' });

        let cumulative = 0.00,
            cumulativeNoLeave = 0.00,
            cumulativeLeave = 0.00;

        result.timeEntries.forEach(entry => {
            const row = table.createEl('tr');

            let leaveText = '';

            if (entry.leaveType != 'none') {
                leaveText = 'Yes ';
                leaveText += (entry.isFiledLeave
                    ? Const.FILED_LEAVE_EMOJI
                    : Const.UNFILED_LEAVE_EMOJI);
            }

            cumulative += entry.duration;

            if (entry.leaveType != 'none') {
                cumulativeLeave += entry.duration;
            } else {
                cumulativeNoLeave += entry.duration;
            }

            row.createEl('td', { text: entry.timeStart });
            row.createEl('td', { text: entry.timeEnd });
            row.createEl('td', { text: leaveText, cls: 'obstt-nowrap-cell' });
            row.createEl('td').innerHTML = `<code>${hours(entry.duration)}</code>`;
            row.createEl('td').innerHTML = `<code>${hours(cumulativeNoLeave)}</code>`;
            row.createEl('td').innerHTML = `<code>${hours(cumulative)}</code>`;
            row.createEl('td', { text: (entry.tags.length > 0 ? entry.tags.join(', ') : '') });
        });

        let tagKeys = Object.keys(result.tagEntries);

        if (tagKeys.length > 0) {
            // Output tag data.
            let tagTable = this.containerEl.createEl('table');
            let totalTaggedDuration: number = 0;

            let headerRow = tagTable.createEl('tr');

            headerRow.createEl('th', { text: 'Tag' });
            headerRow.createEl('th', { text: 'Hours' });
            headerRow.createEl('th', { text: 'Percent Time' });

            let totalDuration = 0,
                totalPct = 0;

            tagKeys.forEach(tag => {
                let row = tagTable.createEl('tr');
                let pct = Math.round((result.tagEntries[tag] / result.duration.total) * 100);

                totalTaggedDuration += result.tagEntries[tag];
                totalDuration += result.tagEntries[tag];
                totalPct += pct;

                row.createEl('td', { text: tag });
                row.createEl('td').innerHTML = `<code>${hours(result.tagEntries[tag])}</code>`;
                row.createEl('td').innerHTML = `<code>${pct}%</code>`;
            })

            const totalUntaggedDuration = result.duration.total - result.duration.leave - totalTaggedDuration;

            const untaggedPct = Math.round((totalUntaggedDuration / result.duration.total) * 100);

            let untaggedRow = tagTable.createEl('tr');

            totalDuration += totalUntaggedDuration;
            totalPct += untaggedPct;

            untaggedRow.createEl('td', { text: 'Untagged' });
            untaggedRow.createEl('td').innerHTML = `<code>${hours(totalUntaggedDuration)}</code>`;
            untaggedRow.createEl('td').innerHTML = `<code>${untaggedPct}%</code>`;

            // Leave needs to get called out here otherwise the percentages and total hour sums
            // don't make sense.
            if (result.duration.leave > 0) {
                let leavePct = Math.round((result.duration.leave / result.duration.total) * 100);
                let leaveRow = tagTable.createEl('tr');

                leaveRow.createEl('td', { text: 'Leave' });
                leaveRow.createEl('td').innerHTML = `<code>${hours(result.duration.leave)}</code>`;
                leaveRow.createEl('td').innerHTML = `<code>${leavePct}%</code>`;

                totalDuration += result.duration.leave;
                totalPct += leavePct;
            }

            let totalRow = tagTable.createEl('tr');

            totalRow.createEl('td');
            totalRow.createEl('td').innerHTML = `<code>${hours(totalDuration)}</code>`;
            totalRow.createEl('td').innerHTML = `<code>${totalPct}%</code>`;
        }

    }
}