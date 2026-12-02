package com.fnts.task;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.fnts.auth.CurrentUser;
import com.fnts.task.TaskDtos.DoneRequest;
import com.fnts.task.TaskDtos.GroupMoveRequest;
import com.fnts.task.TaskDtos.GroupOrderRequest;
import com.fnts.task.TaskDtos.GroupRequest;
import com.fnts.task.TaskDtos.GroupResponse;
import com.fnts.task.TaskDtos.TagRequest;
import com.fnts.task.TaskDtos.TagResponse;
import com.fnts.task.TaskDtos.TaskListResponse;
import com.fnts.task.TaskDtos.TaskRequest;
import com.fnts.task.TaskDtos.TaskResponse;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    private final TaskService taskService;

    public TaskController(TaskService taskService) {
        this.taskService = taskService;
    }

    @GetMapping
    public TaskListResponse list(@AuthenticationPrincipal CurrentUser user) {
        return taskService.list(user.id());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public TaskResponse add(@AuthenticationPrincipal CurrentUser user,
                            @Valid @RequestBody TaskRequest request) {
        return taskService.add(user.id(), request);
    }

    @PutMapping("/{id}")
    public TaskResponse update(@AuthenticationPrincipal CurrentUser user,
                               @PathVariable Long id,
                               @Valid @RequestBody TaskRequest request) {
        return taskService.update(user.id(), id, request);
    }

    @PutMapping("/{id}/done")
    public TaskResponse setDone(@AuthenticationPrincipal CurrentUser user,
                                @PathVariable Long id,
                                @Valid @RequestBody DoneRequest request) {
        return taskService.setDone(user.id(), id, request.done());
    }

    @PutMapping("/{id}/group")
    public TaskResponse setGroup(@AuthenticationPrincipal CurrentUser user,
                                 @PathVariable Long id,
                                 @RequestBody GroupMoveRequest request) {
        return taskService.setGroup(user.id(), id, request.groupId());
    }

    @PostMapping("/groups")
    @ResponseStatus(HttpStatus.CREATED)
    public GroupResponse addGroup(@AuthenticationPrincipal CurrentUser user,
                                  @Valid @RequestBody GroupRequest request) {
        return taskService.addGroup(user.id(), request);
    }

    /** Returns every group in its new order. */
    @PutMapping("/groups/order")
    public List<GroupResponse> reorderGroups(@AuthenticationPrincipal CurrentUser user,
                                             @Valid @RequestBody GroupOrderRequest request) {
        return taskService.reorderGroups(user.id(), request.groupIds());
    }

    @PutMapping("/groups/{id}")
    public GroupResponse updateGroup(@AuthenticationPrincipal CurrentUser user,
                                     @PathVariable Long id,
                                     @Valid @RequestBody GroupRequest request) {
        return taskService.updateGroup(user.id(), id, request);
    }

    /** Its tasks stay, out of any group — or, with {@code tasks=true}, its open ones go too. */
    @DeleteMapping("/groups/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteGroup(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id,
                            @RequestParam(name = "tasks", defaultValue = "false") boolean withTasks) {
        taskService.deleteGroup(user.id(), id, withTasks);
    }

    @PostMapping("/tags")
    @ResponseStatus(HttpStatus.CREATED)
    public TagResponse addTag(@AuthenticationPrincipal CurrentUser user,
                              @Valid @RequestBody TagRequest request) {
        return taskService.addTag(user.id(), request);
    }

    @PutMapping("/tags/{id}")
    public TagResponse updateTag(@AuthenticationPrincipal CurrentUser user,
                                 @PathVariable Long id,
                                 @Valid @RequestBody TagRequest request) {
        return taskService.updateTag(user.id(), id, request);
    }

    @DeleteMapping("/tags/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteTag(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        taskService.deleteTag(user.id(), id);
    }

    /** Clears every finished task at once. */
    @DeleteMapping("/done")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearDone(@AuthenticationPrincipal CurrentUser user) {
        taskService.clearDone(user.id());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        taskService.delete(user.id(), id);
    }
}
