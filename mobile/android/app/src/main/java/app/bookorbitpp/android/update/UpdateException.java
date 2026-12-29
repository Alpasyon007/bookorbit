package app.bookorbitpp.android.update;

final class UpdateException extends Exception {

    final UpdateFailure failure;

    UpdateException(UpdateFailure failure) {
        super(failure.name());
        this.failure = failure;
    }
}
