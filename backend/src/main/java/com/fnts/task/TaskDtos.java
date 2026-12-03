package com.fnts.task;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import com.fnts.common.RichSize;

public class TaskDtos {

    /** Open tasks a user can hold at once; the cap keeps one list bounded. */
    public static final int MAX_OPEN_TASKS = 200;

    /** Tags a user can define, and how many one task can carry. */
    public static final int MAX_TAGS = 30;
    public static final int MAX_TAGS_PER_TASK = 5;

    /** Groups a user can keep at once. */
    public static final int MAX_GROUPS = 50;

    /** The palette a tag picks from; the client maps each name to its shades. */
    public static final String TAG_COLORS =
            "gray|red|orange|amber|green|teal|sky|indigo|violet|pink";

    /** Characters a task title shows at most; its formatting marks do not count. */
    public static final int MAX_TITLE = 120;

    /**
     * The stored title at most, marks included: room for every character to
     * carry its own colour and styles, while one request stays bounded.
     */
    public static final int MAX_TITLE_STORED = 3000;

    public record TaskRequest(
            @NotBlank @RichSize(max = MAX_TITLE, stored = MAX_TITLE_STORED,
                    message = "must be at most " + MAX_TITLE + " characters") String title,
            /** The day it should be done by; null for no deadline. */
            LocalDate dueDate,
            /** Its tags; null leaves them as they are (none for a new task). */
            @Size(max = MAX_TAGS_PER_TASK) List<@NotNull Long> tagIds,
            /**
             * The group a new task goes straight into; null for none. Only read
             * when adding — editing leaves the group alone, moving a task is
             * {@link GroupMoveRequest}'s job, so older clients never drop it.
             */
            Long groupId) {}

    public record GroupRequest(
            @NotBlank @Size(max = 60) String name,
            /** What the problem is about; blank or null for nothing. */
            @Size(max = 500) String note,
            @NotNull @Pattern(regexp = TAG_COLORS, message = "Unknown group colour") String color) {}

    public record GroupResponse(Long id, String name, String note, String color) {}

    /** Group ids top to bottom: all of the user's groups, or only some of them. */
    public record GroupOrderRequest(@NotEmpty List<@NotNull Long> groupIds) {}

    /** Puts a task in a group, or takes it out of any with null. */
    public record GroupMoveRequest(Long groupId) {}

    public record TagRequest(
            @NotBlank @Size(max = 24) String name,
            @NotNull @Pattern(regexp = TAG_COLORS, message = "Unknown tag colour") String color) {}

    public record TagResponse(Long id, String name, String color) {}

    public record DoneRequest(@NotNull Boolean done) {}

    public record TaskResponse(
            Long id,
            String title,
            LocalDate dueDate,
            boolean done,
            /** The group it sits in; null for none. */
            Long groupId,
            /** In the order the tags were made, so chips never shuffle. */
            List<TagResponse> tags) {}

    public record TaskListResponse(
            /** The user's logical today, so the client can say "overdue". */
            LocalDate today,
            /** Still to do: deadlines first (soonest on top), then the rest oldest first. */
            List<TaskResponse> open,
            /** Recently finished, most recent first. */
            List<TaskResponse> done,
            /** Every tag the user has, oldest first. */
            List<TagResponse> tags,
            /** Every group the user has, oldest first. */
            List<GroupResponse> groups) {}

    public static TaskResponse toResponse(Task task) {
        List<TagResponse> tags = task.getTags().stream()
                .sorted(Comparator.comparing(TaskTag::getId))
                .map(TaskDtos::toResponse)
                .toList();
        return new TaskResponse(task.getId(), task.getTitle(), task.getDueDate(), task.isDone(),
                task.getGroup() == null ? null : task.getGroup().getId(), tags);
    }

    public static TagResponse toResponse(TaskTag tag) {
        return new TagResponse(tag.getId(), tag.getName(), tag.getColor());
    }

    public static GroupResponse toResponse(TaskGroup group) {
        return new GroupResponse(group.getId(), group.getName(), group.getNote(), group.getColor());
    }

    private TaskDtos() {}
}
