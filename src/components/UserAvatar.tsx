import React, { useState } from 'react';

interface UserAvatarProps {
  name: string;
  avatarUrl?: string;
  className: string;
}

/**
 * Displays the user's OAuth profile photo with an initial-letter fallback.
 */
export const UserAvatar: React.FC<UserAvatarProps> = ({ name, avatarUrl, className }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name.trim().charAt(0) || 'U').toUpperCase();

  return (
    <div className={className}>
      {avatarUrl && !imgFailed ? (
        <img
          src={avatarUrl}
          alt={name}
          className="avatar-img"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      ) : (
        initial
      )}
    </div>
  );
};
