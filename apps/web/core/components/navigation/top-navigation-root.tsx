/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import { observer } from "mobx-react";
import { useState } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { FileText, Sparkles } from "lucide-react";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { Button } from "@plane/propel/button";
import { cn } from "@plane/utils";
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useInstance } from "@/hooks/store/use-instance";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { TopNavPowerK } from "@/components/navigation";
import { CreateIssuesFromDocxModal } from "@/components/issues/create-from-docx/modal";
import { HelpMenuRoot } from "@/components/workspace/sidebar/help-section/root";
import { UserMenuRoot } from "@/components/workspace/sidebar/user-menu-root";
import { WorkspaceMenuRoot } from "@/components/workspace/sidebar/workspace-menu-root";
import { useAppRailPreferences } from "@/hooks/use-navigation-preferences";
import { Tooltip } from "@plane/propel/tooltip";
import { AppSidebarItem } from "@/components/sidebar/sidebar-item";
import { InboxIcon } from "@plane/propel/icons";
import useSWR from "swr";
import { useWorkspaceNotifications } from "@/hooks/store/notifications";
// local imports
import { StarUsOnGitHubLink } from "@/app/(all)/[workspaceSlug]/(projects)/star-us-link";

export const TopNavigationRoot = observer(function TopNavigationRoot() {
  // router
  const { workspaceSlug, projectId: routeProjectId } = useParams();
  const pathname = usePathname();
  const projectId = routeProjectId?.toString();
  const workspaceSlugValue = workspaceSlug?.toString();
  const [isDocxModalOpen, setIsDocxModalOpen] = useState(false);

  // store hooks
  const { unreadNotificationsCount, getUnreadNotificationsCount } = useWorkspaceNotifications();
  const { preferences } = useAppRailPreferences();

  const showLabel = preferences.displayMode === "icon_with_label";

  // Create button (same rules as the sidebar "New work item" button)
  // Ask GMC Jira button (Admin/Member only, and only when turned on in God Mode)
  const { toggleCreateIssueModal, toggleAskGmcJiraModal } = useCommandPalette();
  const { config } = useInstance();
  const { joinedProjectIds, getPartialProjectById } = useProject();
  const { allowPermissions } = useUserPermissions();
  const project = projectId ? getPartialProjectById(projectId) : undefined;
  const canCreateFromDocx = Boolean(
    projectId &&
    workspaceSlugValue &&
    project &&
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlugValue,
      projectId
    )
  );
  const canCreateIssue =
    joinedProjectIds.length > 0 &&
    allowPermissions([EUserPermissions.ADMIN, EUserPermissions.MEMBER], EUserPermissionsLevel.WORKSPACE);
  const canUseAskGmcJira =
    Boolean(config?.is_ai_ask_enabled) &&
    Boolean(config?.has_llm_configured) &&
    allowPermissions([EUserPermissions.ADMIN, EUserPermissions.MEMBER], EUserPermissionsLevel.WORKSPACE);

  // Fetch notification count
  useSWR(
    workspaceSlug ? "WORKSPACE_UNREAD_NOTIFICATION_COUNT" : null,
    workspaceSlug ? () => getUnreadNotificationsCount(workspaceSlug.toString()) : null
  );

  // Calculate notification count
  const isMentionsEnabled = unreadNotificationsCount.mention_unread_notifications_count > 0;
  const totalNotifications = isMentionsEnabled
    ? unreadNotificationsCount.mention_unread_notifications_count
    : unreadNotificationsCount.total_unread_notifications_count;

  return (
    <>
      <div
        className={cn("z-[27] flex min-h-10 w-full items-center bg-canvas px-3.5 transition-all duration-300", {
          "px-2": !showLabel,
        })}
      >
        {/* Workspace Menu */}
        <div className="flex flex-1 shrink-0 items-center gap-3">
          {/* Greenmen Consulting branding */}
          <Link
            href={`/${workspaceSlug?.toString()}/`}
            className="flex shrink-0 items-center"
            aria-label="Greenmen Consulting"
          >
            <img src="/gmc/gmc-icon.png" alt="Greenmen Consulting" className="h-6 w-auto md:hidden" />
            <img src="/gmc/gmc-logo.png" alt="Greenmen Consulting" className="hidden h-7 w-auto md:block" />
          </Link>
          <WorkspaceMenuRoot variant="top-navigation" />
        </div>
        {/* Power K Search + Jira-style Create button */}
        <div className="flex shrink-0 items-center gap-2">
          {canUseAskGmcJira && (
            <Button
              variant="secondary"
              size="lg"
              onClick={() => toggleAskGmcJiraModal(true)}
              aria-label="Ask GMC Jira"
              title="Ask GMC Jira"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-4" />
                <span className="hidden md:inline">Ask GMC Jira</span>
              </span>
            </Button>
          )}
          <TopNavPowerK />
          <Button
            variant="primary"
            size="lg"
            onClick={() => toggleCreateIssueModal(true)}
            disabled={!canCreateIssue}
            aria-label="Create work item"
          >
            + Create
          </Button>
          {canCreateFromDocx && (
            <Button
              variant="secondary"
              size="lg"
              onClick={() => setIsDocxModalOpen(true)}
              aria-label="Create issues from DOCX"
              title="Create issues from DOCX"
            >
              <span className="flex items-center gap-1.5">
                <FileText className="size-4" />
                <span className="hidden md:inline">From DOCX</span>
              </span>
            </Button>
          )}
        </div>
        {/* Additional Actions */}
        <div className="flex flex-1 shrink-0 items-center justify-end gap-1">
          <Tooltip tooltipContent="Inbox" position="bottom">
            <AppSidebarItem
              variant="link"
              item={{
                href: `/${workspaceSlug?.toString()}/notifications/`,
                icon: (
                  <div className="relative">
                    <InboxIcon className="size-5" />
                    {totalNotifications > 0 && (
                      <span className="absolute top-0 right-0 size-2 rounded-full bg-danger-primary" />
                    )}
                  </div>
                ),
                isActive: pathname?.includes("/notifications/"),
              }}
            />
          </Tooltip>
          <HelpMenuRoot />
          <StarUsOnGitHubLink />
          <div className="flex size-8 items-center justify-center rounded-md hover:bg-layer-1-hover">
            <UserMenuRoot />
          </div>
        </div>
      </div>
      {project && workspaceSlugValue && (
        <CreateIssuesFromDocxModal
          isOpen={isDocxModalOpen}
          onClose={() => setIsDocxModalOpen(false)}
          workspaceSlug={workspaceSlugValue}
          projectId={project.id}
          projectName={project.name}
        />
      )}
    </>
  );
});
