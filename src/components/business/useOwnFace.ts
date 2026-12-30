import { useDiscovery } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import { useMyBusiness } from '../../services/social/accounts';

/** Kendi resmin, başkalarının gördüğü hâliyle: onaylı işletmede logo, yoksa profil fotoğrafın. */
export function useOwnFace(): string | undefined {
  const { profilePhotoUri } = useDiscovery();
  const { me } = useSocial();
  return useMyBusiness(Boolean(me?.biz))?.logo ?? profilePhotoUri;
}
