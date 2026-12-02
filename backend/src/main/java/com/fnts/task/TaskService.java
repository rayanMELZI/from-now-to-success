package com.fnts.task;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fnts.checkin.Periods;
import com.fnts.common.ApiException;
import com.fnts.task.TaskDtos.GroupRequest;
import com.fnts.task.TaskDtos.GroupResponse;
import com.fnts.task.TaskDtos.TagRequest;
import com.fnts.task.TaskDtos.TagResponse;
import com.fnts.task.TaskDtos.TaskListResponse;
import com.fnts.task.TaskDtos.TaskRequest;
import com.fnts.task.TaskDtos.TaskResponse;
import com.fnts.user.User;
import com.fnts.user.UserRepository;

/**
 * The tasks list: one-off things to get done. Like the plan it holds no game
 * rules — nothing here touches points, gauges or streaks.
 */
@Service
public class TaskService {

    /** Deadlines first, soonest on top; undated tasks keep the order they were added in. */
    private static final Comparator<Task> OPEN_ORDER = Comparator
            .comparing(Task::getDueDate, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Task::getId);

    private final TaskRepository taskRepository;
    private final TaskTagRepository tagRepository;
    private final TaskGroupRepository groupRepository;
    private final UserRepository userRepository;

    public TaskService(TaskRepository taskRepository, TaskTagRepository tagRepository,
                       TaskGroupRepository groupRepository, UserRepository userRepository) {
        this.taskRepository = taskRepository;
        this.tagRepository = tagRepository;
        this.groupRepository = groupRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public TaskListResponse list(Long userId) {
        User user = load(userId);
        List<TaskResponse> open = taskRepository.findByUserIdAndDoneFalseOrderByIdAsc(userId)
                .stream()
                .sorted(OPEN_ORDER)
                .map(TaskDtos::toResponse)
                .toList();
        List<TaskResponse> done = taskRepository.findTop50ByUserIdAndDoneTrueOrderByDoneAtDesc(userId)
                .stream()
                .map(TaskDtos::toResponse)
                .toList();
        List<TagResponse> tags = tagRepository.findByUserIdOrderByIdAsc(userId)
                .stream()
                .map(TaskDtos::toResponse)
                .toList();
        List<GroupResponse> groups = groupRepository.findByUserIdOrderBySortOrderAscIdAsc(userId)
                .stream()
                .map(TaskDtos::toResponse)
                .toList();
        return new TaskListResponse(Periods.logicalToday(user), open, done, tags, groups);
    }

    @Transactional
    public TaskResponse add(Long userId, TaskRequest request) {
        User user = load(userId);
        if (taskRepository.countByUserIdAndDoneFalse(userId) >= TaskDtos.MAX_OPEN_TASKS) {
            throw ApiException.badRequest(
                    "You can keep at most " + TaskDtos.MAX_OPEN_TASKS + " open tasks");
        }
        Task task = new Task();
        task.setUser(user);
        if (request.groupId() != null) task.setGroup(getOwnedGroup(userId, request.groupId()));
        apply(userId, task, request);
        return TaskDtos.toResponse(taskRepository.save(task));
    }

    @Transactional
    public TaskResponse update(Long userId, Long taskId, TaskRequest request) {
        Task task = getOwned(userId, taskId);
        apply(userId, task, request);
        return TaskDtos.toResponse(task);
    }

    /** Moves a task into a group, or out of any with a null group id. */
    @Transactional
    public TaskResponse setGroup(Long userId, Long taskId, Long groupId) {
        Task task = getOwned(userId, taskId);
        task.setGroup(groupId == null ? null : getOwnedGroup(userId, groupId));
        return TaskDtos.toResponse(task);
    }

    @Transactional
    public TaskResponse setDone(Long userId, Long taskId, boolean done) {
        Task task = getOwned(userId, taskId);
        task.markDone(done);
        return TaskDtos.toResponse(task);
    }

    @Transactional
    public void delete(Long userId, Long taskId) {
        taskRepository.delete(getOwned(userId, taskId));
    }

    /** Empties the finished list; plan lines that stood for them keep their title. */
    @Transactional
    public void clearDone(Long userId) {
        taskRepository.deleteDone(userId);
    }

    @Transactional
    public TagResponse addTag(Long userId, TagRequest request) {
        User user = load(userId);
        if (tagRepository.countByUserId(userId) >= TaskDtos.MAX_TAGS) {
            throw ApiException.badRequest("You can have at most " + TaskDtos.MAX_TAGS + " tags");
        }
        TaskTag tag = new TaskTag();
        tag.setUser(user);
        applyTag(userId, tag, request);
        return TaskDtos.toResponse(tagRepository.save(tag));
    }

    /** Renaming or recolouring shows on every task that carries the tag. */
    @Transactional
    public TagResponse updateTag(Long userId, Long tagId, TagRequest request) {
        TaskTag tag = getOwnedTag(userId, tagId);
        applyTag(userId, tag, request);
        return TaskDtos.toResponse(tag);
    }

    /** Takes the tag off every task (the links go with it), then drops it. */
    @Transactional
    public void deleteTag(Long userId, Long tagId) {
        tagRepository.delete(getOwnedTag(userId, tagId));
    }

    @Transactional
    public GroupResponse addGroup(Long userId, GroupRequest request) {
        User user = load(userId);
        if (groupRepository.countByUserId(userId) >= TaskDtos.MAX_GROUPS) {
            throw ApiException.badRequest(
                    "You can have at most " + TaskDtos.MAX_GROUPS + " groups");
        }
        TaskGroup group = new TaskGroup();
        group.setUser(user);
        applyGroup(userId, group, request);
        // New groups land at the bottom of the user's order.
        group.setSortOrder(groupRepository.findTopByUserIdOrderBySortOrderDesc(userId)
                .map(last -> last.getSortOrder() + 1)
                .orElse(1));
        return TaskDtos.toResponse(groupRepository.save(group));
    }

    @Transactional
    public GroupResponse updateGroup(Long userId, Long groupId, GroupRequest request) {
        TaskGroup group = getOwnedGroup(userId, groupId);
        applyGroup(userId, group, request);
        return TaskDtos.toResponse(group);
    }

    /**
     * Puts groups in a new order. The ids may be only some of the user's
     * groups (those a tag filter leaves on screen): they take over the slots
     * that subset already held, so the others keep their exact place.
     */
    @Transactional
    public List<GroupResponse> reorderGroups(Long userId, List<Long> groupIds) {
        List<TaskGroup> all = groupRepository.findByUserIdOrderBySortOrderAscIdAsc(userId);
        // Make positions dense and distinct first so slot swapping is well-defined.
        for (int i = 0; i < all.size(); i++) {
            all.get(i).setSortOrder(i + 1);
        }
        Map<Long, TaskGroup> byId = all.stream()
                .collect(Collectors.toMap(TaskGroup::getId, group -> group));
        List<TaskGroup> moved = new ArrayList<>();
        Set<Long> seen = new HashSet<>();
        for (Long groupId : groupIds) {
            if (!seen.add(groupId)) {
                throw ApiException.badRequest("Duplicate group in the new order");
            }
            TaskGroup group = byId.get(groupId);
            if (group == null) {
                throw ApiException.notFound("Group not found");
            }
            moved.add(group);
        }
        List<Integer> slots = moved.stream().map(TaskGroup::getSortOrder).sorted().toList();
        for (int i = 0; i < moved.size(); i++) {
            moved.get(i).setSortOrder(slots.get(i));
        }
        return all.stream()
                .sorted(Comparator.comparingInt(TaskGroup::getSortOrder)
                        .thenComparing(TaskGroup::getId))
                .map(TaskDtos::toResponse)
                .toList();
    }

    /**
     * Drops a group. Its tasks stay on the list, out of any group — unless
     * {@code withTasks} is set, then its open tasks go too (finished ones
     * stay in the finished list).
     */
    @Transactional
    public void deleteGroup(Long userId, Long groupId, boolean withTasks) {
        TaskGroup group = getOwnedGroup(userId, groupId);
        List<Task> members = taskRepository.findByUserIdAndGroupId(userId, groupId);
        for (Task task : members) {
            if (withTasks && !task.isDone()) taskRepository.delete(task);
            else task.setGroup(null);
        }
        taskRepository.flush();
        groupRepository.delete(group);
    }

    public Task getOwned(Long userId, Long taskId) {
        return taskRepository.findByIdAndUserId(taskId, userId)
                .orElseThrow(() -> ApiException.notFound("Task not found"));
    }

    private void apply(Long userId, Task task, TaskRequest request) {
        task.setTitle(request.title().trim());
        task.setDueDate(request.dueDate());
        if (request.tagIds() != null) {
            List<TaskTag> tags = request.tagIds().isEmpty()
                    ? List.of()
                    : tagRepository.findByUserIdAndIdIn(userId, request.tagIds());
            task.setTags(new LinkedHashSet<>(tags));
        }
    }

    /** Names are encrypted, so uniqueness is checked here rather than by an index. */
    private void applyTag(Long userId, TaskTag tag, TagRequest request) {
        String name = request.name().trim();
        boolean taken = tagRepository.findByUserIdOrderByIdAsc(userId).stream()
                .anyMatch(other -> !other.getId().equals(tag.getId())
                        && other.getName().equalsIgnoreCase(name));
        if (taken) {
            throw ApiException.conflict("You already have a tag called \"" + name + "\"");
        }
        tag.setName(name);
        tag.setColor(request.color());
    }

    /** Names are encrypted, so uniqueness is checked here rather than by an index. */
    private void applyGroup(Long userId, TaskGroup group, GroupRequest request) {
        String name = request.name().trim();
        boolean taken = groupRepository.findByUserIdOrderByIdAsc(userId).stream()
                .anyMatch(other -> !other.getId().equals(group.getId())
                        && other.getName().equalsIgnoreCase(name));
        if (taken) {
            throw ApiException.conflict("You already have a group called \"" + name + "\"");
        }
        String note = request.note() == null ? "" : request.note().trim();
        group.setName(name);
        group.setNote(note.isEmpty() ? null : note);
        group.setColor(request.color());
    }

    private TaskGroup getOwnedGroup(Long userId, Long groupId) {
        return groupRepository.findByIdAndUserId(groupId, userId)
                .orElseThrow(() -> ApiException.notFound("Group not found"));
    }

    private TaskTag getOwnedTag(Long userId, Long tagId) {
        return tagRepository.findByIdAndUserId(tagId, userId)
                .orElseThrow(() -> ApiException.notFound("Tag not found"));
    }

    private User load(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User not found"));
    }
}
