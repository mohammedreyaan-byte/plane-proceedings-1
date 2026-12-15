# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Repair state data written by an old work item type seed.

Two problems made the state list of many work items empty:

1. Some projects had invalid or shifted state groups (Backlog stored as ``triaged``,
   Todo as ``started`` and Cancelled as ``completed``). Open-work filters and reports
   then skipped those states.
2. Work items created before workflows existed stayed in a state that is not part of
   the workflow of their type (for example a Bug in Todo). Such items have no moves in
   the state list.

This migration fixes the groups and moves those items to the first state of their
workflow, the same place new items of that type start.
"""

from django.db import migrations
from django.utils import timezone

# (state name, wrong group, correct group) written by the old seed.
STATE_GROUP_FIXES = (
    ("Backlog", "triaged", "backlog"),
    ("Todo", "started", "unstarted"),
    ("Cancelled", "completed", "cancelled"),
)


def repair_workflow_state_data(apps, schema_editor):
    Project = apps.get_model("db", "Project")
    State = apps.get_model("db", "State")
    Workflow = apps.get_model("db", "Workflow")
    WorkflowState = apps.get_model("db", "WorkflowState")
    Issue = apps.get_model("db", "Issue")

    # 1. Fix the shifted state groups, only in projects that carry the invalid group.
    project_ids = list(Project.objects.filter(is_issue_type_enabled=True).values_list("id", flat=True))
    broken_projects = set(
        State.objects.filter(
            project_id__in=project_ids, group="triaged", deleted_at__isnull=True
        ).values_list("project_id", flat=True)
    )
    for project_id in broken_projects:
        for name, old_group, new_group in STATE_GROUP_FIXES:
            State.objects.filter(
                project_id=project_id, name=name, group=old_group, deleted_at__isnull=True
            ).update(group=new_group)

    # 2. Move work items whose state is outside the workflow of their type to its first
    # state. Intake (triage) items are left alone: they enter the workflow when accepted.
    workflows = Workflow.objects.filter(
        is_active=True, is_default=True, issue_type__isnull=False, deleted_at__isnull=True
    )
    for workflow in workflows:
        rows = list(WorkflowState.objects.filter(workflow_id=workflow.id, deleted_at__isnull=True))
        initial = next((row for row in rows if row.is_initial), None)
        if initial is None:
            continue
        mapped_state_ids = {row.state_id for row in rows}
        stray_ids = list(
            Issue._base_manager.filter(
                project_id=workflow.project_id,
                type_id=workflow.issue_type_id,
                deleted_at__isnull=True,
                is_draft=False,
            )
            .exclude(state_id__in=mapped_state_ids)
            .exclude(state__group="triage")
            .values_list("pk", flat=True)
        )
        if stray_ids:
            Issue._base_manager.filter(pk__in=stray_ids).update(
                state_id=initial.state_id, completed_at=None, updated_at=timezone.now()
            )


class Migration(migrations.Migration):

    dependencies = [
        ("db", "0133_ai_ask_usage_log_and_feature_flag"),
    ]

    operations = [
        migrations.RunPython(repair_workflow_state_data, migrations.RunPython.noop),
    ]
